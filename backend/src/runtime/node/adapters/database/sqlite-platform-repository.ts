import { chmod, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { approvalIssue } from '../../../../shared/domain/review.js';
import type {
  Account,
  ExamDetail,
  Extraction,
  PracticeData,
  PracticeOutcome,
  ReviewInput,
  UploadRecord,
  User,
} from '../../../../shared/domain/types.js';
import type { IamRepository } from '../../../../features/iam/ports/iam-ports.js';
import type {
  NewUpload,
  UploadRepository,
  UploadRow,
} from '../../../../features/uploads/ports/upload-ports.js';
import type { PracticeRepository } from '../../../../features/practice/ports/practice-ports.js';
import type { NodeSettings } from '../../settings.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at INTEGER,
  replaced_by_token_hash TEXT
);
CREATE INDEX IF NOT EXISTS refresh_tokens_family_idx
  ON refresh_tokens(family_id, revoked_at);
CREATE INDEX IF NOT EXISTS refresh_tokens_expiry_idx
  ON refresh_tokens(expires_at);
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  display_title TEXT NOT NULL DEFAULT '',
  stored_path TEXT NOT NULL UNIQUE,
  media_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('queued','processing','needs_review','complete','failed')),
  analysis_method TEXT,
  analysis_version TEXT NOT NULL DEFAULT '',
  preview_pending INTEGER NOT NULL DEFAULT 0 CHECK(preview_pending IN (0,1)),
  analysis_attempt_id TEXT NOT NULL DEFAULT '',
  analysis_lease_until INTEGER,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS uploads_owner_idx ON uploads(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS stimuli (
  id TEXT PRIMARY KEY,
  upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  source_ref_json TEXT NOT NULL,
  UNIQUE(upload_id, position)
);
CREATE TABLE IF NOT EXISTS item_sets (
  id TEXT PRIMARY KEY,
  upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  stimulus_id TEXT NOT NULL REFERENCES stimuli(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  source_ref_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE(upload_id, position)
);
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  item_set_id TEXT NOT NULL REFERENCES item_sets(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  position INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL,
  answer_text TEXT,
  skill TEXT NOT NULL,
  task_type TEXT NOT NULL,
  review_status TEXT NOT NULL CHECK(review_status IN ('needs_review','approved')),
  source_ref_json TEXT NOT NULL,
  UNIQUE(upload_id, position)
);
CREATE INDEX IF NOT EXISTS items_owner_filter_idx ON items(upload_id, review_status, skill,
  task_type);
CREATE TABLE IF NOT EXISTS practice_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  skill TEXT NOT NULL,
  task_type TEXT NOT NULL,
  current_index INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('in_progress','complete')),
  created_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS practice_owner_idx ON practice_sessions(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS practice_session_items (
  session_id TEXT NOT NULL REFERENCES practice_sessions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY(session_id, item_id),
  UNIQUE(session_id, position)
);
CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES practice_sessions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  submitted_answer TEXT NOT NULL,
  is_correct INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, item_id)
);
`;

type Row = Record<string, unknown>;
const ID_PATTERN = /^[0-9a-fA-F-]{36}$/;

function asRow(value: unknown): Row | null {
  return value && typeof value === 'object' ? value as Row : null;
}
function asRows(value: unknown[]): Row[] {
  return value.map(asRow).filter((row): row is Row => row !== null);
}
function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');
}
function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export class SQLitePlatformRepository
  implements IamRepository, UploadRepository, PracticeRepository {
  private constructor(private readonly database: DatabaseSync) {}

  static async open(settings: NodeSettings): Promise<SQLitePlatformRepository> {
    await mkdir(settings.dataDir, { recursive: true, mode: 0o700 });
    const databasePath = path.join(settings.dataDir, 'learning-platform.sqlite3');
    const database = new DatabaseSync(databasePath, { timeout: 10_000 });
    database.exec(
      'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 10000; PRAGMA journal_mode = WAL;',
    );
    const repository = new SQLitePlatformRepository(database);
    repository.initialize();
    await chmod(databasePath, 0o600).catch(() => undefined);
    return repository;
  }

  close(): void {
    this.database.close();
  }

  private initialize(): void {
    this.database.exec(SCHEMA);
    const uploadColumns = new Set(
      asRows(this.database.prepare('PRAGMA table_info(uploads)').all()).map((row) =>
        String(row.name)
      ),
    );
    if (!uploadColumns.has('display_title')) {
      this.database.exec("ALTER TABLE uploads ADD COLUMN display_title TEXT NOT NULL DEFAULT ''");
    }
    if (!uploadColumns.has('analysis_version')) {
      this.database.exec(
        "ALTER TABLE uploads ADD COLUMN analysis_version TEXT NOT NULL DEFAULT ''",
      );
    }
    if (!uploadColumns.has('preview_pending')) {
      this.database.exec(
        'ALTER TABLE uploads ADD COLUMN preview_pending INTEGER NOT NULL DEFAULT 0',
      );
    }
    if (!uploadColumns.has('analysis_attempt_id')) {
      this.database.exec(
        "ALTER TABLE uploads ADD COLUMN analysis_attempt_id TEXT NOT NULL DEFAULT ''",
      );
    }
    if (!uploadColumns.has('analysis_lease_until')) {
      this.database.exec('ALTER TABLE uploads ADD COLUMN analysis_lease_until INTEGER');
    }
    this.database.exec(
      `CREATE INDEX IF NOT EXISTS uploads_analysis_recovery_idx
        ON uploads(status, analysis_lease_until)`,
    );
    const itemSetColumns = new Set(
      asRows(this.database.prepare('PRAGMA table_info(item_sets)').all()).map((row) =>
        String(row.name)
      ),
    );
    if (!itemSetColumns.has('source_ref_json')) {
      this.database.exec(
        "ALTER TABLE item_sets ADD COLUMN source_ref_json TEXT NOT NULL DEFAULT '{}'",
      );
    }

    const queuedWithoutAttempt = asRows(
      this.database.prepare(
        "SELECT id FROM uploads WHERE analysis_attempt_id='' AND status IN ('queued','processing')",
      ).all(),
    );
    const assignAttempt = this.database.prepare(
      "UPDATE uploads SET analysis_attempt_id=? WHERE id=? AND analysis_attempt_id=''",
    );
    for (const row of queuedWithoutAttempt) {
      assignAttempt.run(randomUUID(), String(row.id));
    }
  }

  createUser(email: string, displayName: string, passwordHash: string): string {
    const id = randomUUID();
    this.database.prepare(
      'INSERT INTO users(id,email,display_name,password_hash,created_at) VALUES(?,?,?,?,?)',
    )
      .run(id, email.toLowerCase(), displayName, passwordHash, nowIso());
    return id;
  }

  getUserByEmail(email: string): Account | null {
    const row = asRow(
      this.database.prepare('SELECT * FROM users WHERE email=?').get(email.toLowerCase()),
    );
    return row ? row as unknown as Account : null;
  }

  getUser(userId: string): User | null {
    const row = asRow(
      this.database.prepare('SELECT id,email,display_name,created_at FROM users WHERE id=?').get(
        userId,
      ),
    );
    return row ? row as unknown as User : null;
  }

  createRefreshToken(
    tokenHash: string,
    userId: string,
    familyId: string,
    expiresAt: number,
  ): void {
    this.database.prepare(
      `INSERT INTO refresh_tokens(
        token_hash,
        family_id,
        user_id,
        expires_at,
        created_at
      ) VALUES(?,?,?,?,?)`,
    )
      .run(tokenHash, familyId, userId, expiresAt, nowIso());
  }

  findRefreshToken(
    tokenHash: string,
    now: number,
  ): { userId: string; familyId: string; expiresAt: number } | null {
    const row = asRow(
      this.database.prepare(
        `SELECT user_id,family_id,expires_at FROM refresh_tokens
          WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?`,
      ).get(tokenHash, now),
    );
    if (!row) return null;

    return {
      userId: String(row.user_id),
      familyId: String(row.family_id),
      expiresAt: Number(row.expires_at),
    };
  }

  rotateRefreshToken(
    tokenHash: string,
    replacementHash: string,
    now: number,
  ): boolean {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const storedToken = this.findRefreshToken(tokenHash, now);
      if (!storedToken) {
        this.database.exec('ROLLBACK');
        return false;
      }

      const revoked = this.database.prepare(
        `UPDATE refresh_tokens SET revoked_at=?,replaced_by_token_hash=?
          WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?`,
      ).run(now, replacementHash, tokenHash, now);

      if (Number(revoked.changes) === 0) {
        this.database.exec('ROLLBACK');
        return false;
      }

      this.database.prepare(
        `INSERT INTO refresh_tokens(
          token_hash,
          family_id,
          user_id,
          expires_at,
          created_at
        ) VALUES(?,?,?,?,?)`,
      ).run(
        replacementHash,
        storedToken.familyId,
        storedToken.userId,
        storedToken.expiresAt,
        nowIso(),
      );

      this.database.exec('COMMIT');
      return true;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  revokeRefreshTokenFamily(tokenHash: string, now: number): void {
    this.database.prepare(
      `UPDATE refresh_tokens SET revoked_at=? WHERE family_id=(
        SELECT family_id FROM refresh_tokens WHERE token_hash=?
      ) AND revoked_at IS NULL`,
    ).run(now, tokenHash);
  }

  deleteExpiredRefreshTokens(now: number): void {
    this.database.prepare('DELETE FROM refresh_tokens WHERE expires_at<=?').run(now);
  }

  createUpload(upload: NewUpload): void {
    const now = nowIso();
    this.database.prepare(
      `INSERT INTO uploads(id,user_id,original_name,display_title,stored_path,
        media_type,size_bytes,sha256,status,analysis_attempt_id,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,'queued',?,?,?)`,
    ).run(
      upload.id,
      upload.userId,
      upload.originalName,
      upload.displayTitle.slice(0, 120),
      upload.storedPath,
      upload.mediaType,
      upload.sizeBytes,
      upload.sha256,
      upload.analysisAttemptId,
      now,
      now,
    );
  }

  getUpload(uploadId: string, userId: string): UploadRecord | null {
    const row = asRow(
      this.database.prepare(
        `SELECT u.*,(SELECT COUNT(*) FROM items i WHERE i.upload_id=u.id) AS item_count,(SELECT
          COUNT(*) FROM items i WHERE i.upload_id=u.id AND i.review_status='approved') AS
          approved_count FROM uploads u WHERE u.id=? AND u.user_id=?`,
      ).get(uploadId, userId),
    );
    return row ? row as unknown as UploadRecord : null;
  }

  getUploadForWorker(uploadId: string): UploadRow | null {
    const row = asRow(this.database.prepare('SELECT * FROM uploads WHERE id=?').get(uploadId));
    return row ? row as unknown as UploadRow : null;
  }

  listUploads(userId: string): UploadRecord[] {
    return asRows(
      this.database.prepare(
        `SELECT u.*,(SELECT COUNT(*) FROM items i WHERE i.upload_id=u.id) AS item_count,(SELECT
          COUNT(*) FROM items i WHERE i.upload_id=u.id AND i.review_status='approved') AS
          approved_count FROM uploads u WHERE u.user_id=? ORDER BY u.created_at DESC`,
      ).all(userId),
    ) as unknown as UploadRecord[];
  }

  setUploadStatus(uploadId: string, status: string, options: {
    analysisMethod?: string | null;
    analysisVersion?: string | null;
    errorCode?: string | null;
    previewPending?: boolean;
    attemptId?: string;
  } = {}): boolean {
    const result = this.database.prepare(
      `UPDATE uploads SET status=?,analysis_method=COALESCE(?,analysis_method),
        analysis_version=COALESCE(?,analysis_version),preview_pending=COALESCE(?,
          preview_pending),analysis_lease_until=CASE
        WHEN ? IN ('needs_review','failed') THEN NULL ELSE analysis_lease_until END,
          error_code=?,updated_at=?
        WHERE id=? AND (? IS NULL OR analysis_attempt_id=?)`,
    ).run(
      status,
      options.analysisMethod ?? null,
      options.analysisVersion ?? null,
      options.previewPending === undefined ? null : Number(options.previewPending),
      status,
      options.errorCode ?? null,
      nowIso(),
      uploadId,
      options.attemptId ?? null,
      options.attemptId ?? null,
    );
    return Number(result.changes) > 0;
  }

  claimAnalysis(uploadId: string, attemptId: string, now: number, leaseUntil: number) {
    const result = this.database.prepare(
      `UPDATE uploads SET status='processing',analysis_lease_until=? WHERE id=? AND
        analysis_attempt_id=?
        AND (status='queued' OR (status='processing' AND COALESCE(analysis_lease_until,0)<=?))`,
    ).run(leaseUntil, uploadId, attemptId, now);

    if (Number(result.changes) > 0) {
      const upload = asRow(
        this.database.prepare(
          'SELECT * FROM uploads WHERE id=?',
        ).get(uploadId),
      ) as unknown as UploadRow | null;
      return upload ? { status: 'claimed' as const, upload } : { status: 'stale' as const };
    }

    const upload = asRow(
      this.database.prepare(
        'SELECT * FROM uploads WHERE id=?',
      ).get(uploadId),
    ) as unknown as UploadRow | null;
    if (!upload || upload.analysis_attempt_id !== attemptId) {
      return { status: 'stale' as const };
    }
    if (
      upload.status === 'processing' &&
      Number(upload.analysis_lease_until ?? 0) > now
    ) {
      return { status: 'busy' as const };
    }

    return { status: 'stale' as const };
  }

  listRecoverableAnalysisJobs(now: number): Array<{ uploadId: string; attemptId: string }> {
    return asRows(
      this.database.prepare(
        `SELECT id,analysis_attempt_id FROM uploads WHERE status='queued' OR (status='processing'
          AND COALESCE(analysis_lease_until,0)<=?)`,
      ).all(now),
    ).map((row) => ({
      uploadId: String(row.id),
      attemptId: String(row.analysis_attempt_id),
    }));
  }

  saveAnalysis(
    uploadId: string,
    analysisMethod: string,
    analysisVersion: string,
    extraction: Extraction,
  ): boolean {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const upload = asRow(
        this.database.prepare('SELECT id,preview_pending FROM uploads WHERE id=?').get(uploadId),
      );
      if (!upload || Number(upload.preview_pending) !== 1) {
        this.database.exec('ROLLBACK');
        return false;
      }
      this.database.prepare('DELETE FROM stimuli WHERE upload_id=?').run(uploadId);
      const insertStimulus = this.database.prepare(
        `INSERT INTO stimuli(
          id,
          upload_id,
          position,
          kind,
          title,
          content,
          source_ref_json
        ) VALUES(?,?,?,?,?,?,?)`,
      );
      const insertSet = this.database.prepare(
        `INSERT INTO item_sets(id,upload_id,stimulus_id,position,instructions,source_ref_json)
          VALUES(?,?,?,?,?,?)`,
      );
      const insertItem = this.database.prepare(
        `INSERT INTO items(id,upload_id,item_set_id,number,position,prompt,options_json,
          answer_text,skill,task_type,review_status,source_ref_json)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      );
      let setPosition = 0;
      let itemPosition = 0;
      for (const [stimulusPosition, stimulus] of extraction.stimuli.entries()) {
        const stimulusId = randomUUID();
        insertStimulus.run(
          stimulusId,
          uploadId,
          stimulusPosition,
          stimulus.kind,
          stimulus.title,
          stimulus.content,
          JSON.stringify(stimulus.source_ref),
        );
        for (const group of stimulus.groups) {
          const itemSetId = randomUUID();
          insertSet.run(
            itemSetId,
            uploadId,
            stimulusId,
            setPosition++,
            group.instructions,
            JSON.stringify(group.source_ref),
          );
          for (const item of group.questions) {
            insertItem.run(
              randomUUID(),
              uploadId,
              itemSetId,
              item.number,
              itemPosition++,
              item.prompt,
              JSON.stringify(item.options),
              item.answer_text.trim() || null,
              group.skill,
              group.task_type,
              'needs_review',
              JSON.stringify({ question: item.source_ref, answer: item.answer_source_ref }),
            );
          }
        }
      }
      this.database.prepare(
        `UPDATE uploads SET status='needs_review',analysis_method=?,analysis_version=?,
          preview_pending=0,error_code=NULL,updated_at=?
          WHERE id=?`,
      ).run(analysisMethod, analysisVersion, nowIso(), uploadId);
      this.database.exec('COMMIT');
      return true;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  getExamDetail(uploadId: string, userId: string): ExamDetail | null {
    const upload = asRow(
      this.database.prepare('SELECT * FROM uploads WHERE id=? AND user_id=?').get(uploadId, userId),
    );
    if (!upload) return null;
    const stimuli = asRows(
      this.database.prepare('SELECT * FROM stimuli WHERE upload_id=? ORDER BY position').all(
        uploadId,
      ),
    );
    const itemSets = asRows(
      this.database.prepare('SELECT * FROM item_sets WHERE upload_id=? ORDER BY position').all(
        uploadId,
      ),
    );
    const items = asRows(
      this.database.prepare('SELECT * FROM items WHERE upload_id=? ORDER BY position').all(
        uploadId,
      ),
    );
    return {
      upload: upload as unknown as UploadRecord,
      stimuli: stimuli as never,
      item_sets: itemSets as never,
      items: items as never,
    };
  }

  getItemForOwner(
    itemId: string,
    userId: string,
  ): (Record<string, unknown> & { upload_id: string }) | null {
    const row = asRow(
      this.database.prepare(
        `SELECT i.*,u.user_id FROM items i JOIN uploads u ON u.id=i.upload_id WHERE i.id=?
          AND u.user_id=?`,
      ).get(itemId, userId),
    );
    return row ? row as Record<string, unknown> & { upload_id: string } : null;
  }

  reviewItem(itemId: string, userId: string, input: ReviewInput): boolean {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const row = asRow(
        this.database.prepare(
          `SELECT i.upload_id FROM items i JOIN uploads u ON u.id=i.upload_id WHERE i.id=?
            AND u.user_id=?`,
        ).get(itemId, userId),
      );
      if (!row) {
        this.database.exec('ROLLBACK');
        return false;
      }
      this.database.prepare(
        `UPDATE items SET number=?,prompt=?,options_json=?,answer_text=?,skill=?,
          task_type=?,review_status=?
          WHERE id=?`,
      ).run(
        input.number.slice(0, 20),
        input.prompt.slice(0, 4000),
        JSON.stringify(input.options),
        input.answer_text?.slice(0, 200) || null,
        input.skill,
        input.task_type,
        input.approve ? 'approved' : 'needs_review',
        itemId,
      );
      this.updateUploadReviewStatus(String(row.upload_id));
      this.database.exec('COMMIT');
      return true;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  bulkApproveReviewableItems(
    uploadId: string,
    userId: string,
  ): { approved: number; skipped: number } | null {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const upload = asRow(
        this.database.prepare(
          'SELECT id,preview_pending FROM uploads WHERE id=? AND user_id=?',
        ).get(uploadId, userId),
      );
      if (!upload || Number(upload.preview_pending) === 1) {
        this.database.exec('ROLLBACK');
        return null;
      }
      const rows = asRows(
        this.database.prepare(
          `SELECT id,prompt,options_json,answer_text,skill,task_type FROM items WHERE upload_id=?
            AND review_status='needs_review' ORDER BY position`,
        ).all(uploadId),
      );
      let approved = 0;
      let skipped = 0;
      const update = this.database.prepare(
        "UPDATE items SET review_status='approved' WHERE id=? AND review_status='needs_review'",
      );
      for (const row of rows) {
        const options = typeof row.options_json === 'string' ? safeJson(row.options_json) : [];
        if (approvalIssue(row.prompt, options, row.answer_text, row.skill, row.task_type)) {
          skipped += 1;
          continue;
        }
        approved += Number(update.run(String(row.id)).changes);
      }
      this.updateUploadReviewStatus(uploadId);
      this.database.exec('COMMIT');
      return { approved, skipped };
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  addManualItem(uploadId: string, userId: string): boolean {
    const upload = asRow(
      this.database.prepare('SELECT id FROM uploads WHERE id=? AND user_id=?').get(
        uploadId,
        userId,
      ),
    );
    if (!upload) return false;
    this.database.exec('BEGIN IMMEDIATE');
    try {
      let stimulus = asRow(
        this.database.prepare('SELECT id FROM stimuli WHERE upload_id=? ORDER BY position LIMIT 1')
          .get(uploadId),
      );
      let itemSet: Row | null = stimulus
        ? asRow(
          this.database.prepare(
            'SELECT id FROM item_sets WHERE stimulus_id=? ORDER BY position LIMIT 1',
          ).get(String(stimulus.id)),
        )
        : null;
      if (!stimulus) {
        const stimulusId = randomUUID();
        this.database.prepare(
          `INSERT INTO stimuli(id,upload_id,position,kind,title,content,source_ref_json)
            VALUES(?,?,0,'document_section','Uploaded content','', '{}')`,
        )
          .run(stimulusId, uploadId);
        stimulus = { id: stimulusId };
      }
      if (!itemSet) {
        const itemSetId = randomUUID();
        const nextSetPosition = Number(
          asRow(
            this.database.prepare(
              'SELECT COALESCE(MAX(position),-1)+1 AS n FROM item_sets WHERE upload_id=?',
            ).get(uploadId),
          )?.n ?? 0,
        );
        this.database.prepare(
          `INSERT INTO item_sets(id,upload_id,stimulus_id,position,instructions) VALUES(?,?,?,?,
            '')`,
        )
          .run(itemSetId, uploadId, String(stimulus.id), nextSetPosition);
        itemSet = { id: itemSetId };
      }
      const nextPosition = Number(
        asRow(
          this.database.prepare(
            'SELECT COALESCE(MAX(position),-1)+1 AS n FROM items WHERE upload_id=?',
          ).get(uploadId),
        )?.n ?? 0,
      );
      this.database.prepare(
        `INSERT INTO items(id,upload_id,item_set_id,number,position,prompt,options_json,
          answer_text,skill,task_type,review_status,source_ref_json)
          VALUES(?,?,?,?,?,'','[]',NULL,'unknown','unknown','needs_review','{}')`,
      )
        .run(randomUUID(), uploadId, String(itemSet.id), String(nextPosition + 1), nextPosition);
      this.database.prepare("UPDATE uploads SET status='needs_review',updated_at=? WHERE id=?").run(
        nowIso(),
        uploadId,
      );
      this.database.exec('COMMIT');
      return true;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  deleteUpload(uploadId: string, userId: string): UploadRecord | null {
    const row = asRow(
      this.database.prepare('SELECT * FROM uploads WHERE id=? AND user_id=?').get(uploadId, userId),
    );
    if (!row) return null;
    const result = row as unknown as UploadRecord;
    this.database.prepare('DELETE FROM uploads WHERE id=? AND user_id=?').run(uploadId, userId);
    return result;
  }

  retryUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): boolean {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const row = asRow(
        this.database.prepare('SELECT id,status FROM uploads WHERE id=? AND user_id=?').get(
          uploadId,
          userId,
        ),
      );
      if (!row || row.status !== 'failed') {
        this.database.exec('ROLLBACK');
        return false;
      }
      this.database.prepare('DELETE FROM stimuli WHERE upload_id=?').run(uploadId);
      const changed = this.database.prepare(
        `UPDATE uploads SET status='queued',analysis_method=NULL,analysis_version='',
          preview_pending=0,analysis_attempt_id=?,analysis_lease_until=NULL,
            error_code=NULL,updated_at=?
          WHERE id=?`,
      ).run(attemptId, nowIso(), uploadId);
      this.database.exec('COMMIT');
      return Number(changed.changes) > 0;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  retryPreviewUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): boolean {
    const result = this.database.prepare(
      `UPDATE uploads SET status='queued',analysis_method=NULL,analysis_version='',
        preview_pending=0,analysis_attempt_id=?,analysis_lease_until=NULL,
          error_code=NULL,updated_at=?
        WHERE id=? AND user_id=? AND status='needs_review' AND preview_pending=1`,
    ).run(attemptId, nowIso(), uploadId, userId);
    return Number(result.changes) > 0;
  }

  listReadyUploads(userId: string): Array<Record<string, unknown>> {
    return asRows(
      this.database.prepare(
        `SELECT u.id,u.original_name,COALESCE(NULLIF(u.display_title,''),u.original_name)
          AS display_title,u.created_at,COUNT(i.id) AS item_count FROM uploads u JOIN items
          i ON i.upload_id=u.id WHERE u.user_id=? AND u.status='complete' AND
            i.review_status='approved'
          GROUP BY u.id ORDER BY u.created_at DESC`,
      ).all(userId),
    );
  }

  listReadyFilters(userId: string): Array<{ upload_id: string; skill: string; task_type: string }> {
    return asRows(
      this.database.prepare(
        `SELECT DISTINCT u.id AS upload_id,i.skill,i.task_type FROM items i JOIN uploads
          u ON u.id=i.upload_id WHERE u.user_id=? AND u.status='complete' AND
            i.review_status='approved'
          ORDER BY i.skill,i.task_type,u.id`,
      ).all(userId),
    ) as unknown as Array<{ upload_id: string; skill: string; task_type: string }>;
  }

  createPracticeSession(
    userId: string,
    uploadId: string,
    skill: string,
    taskType: string,
  ): { sessionId: string; count: number } | null {
    const sessionId = randomUUID();
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const owner = asRow(
        this.database.prepare(
          "SELECT id FROM uploads WHERE id=? AND user_id=? AND status='complete'",
        ).get(uploadId, userId),
      );
      if (!owner) {
        this.database.exec('ROLLBACK');
        return null;
      }
      const rows = asRows(
        this.database.prepare(
          `SELECT id FROM items WHERE upload_id=? AND review_status='approved' AND skill=?
            AND task_type=? ORDER BY position`,
        ).all(uploadId, skill, taskType),
      );
      if (!rows.length) {
        this.database.exec('ROLLBACK');
        return null;
      }
      this.database.prepare(
        `INSERT INTO practice_sessions(id,user_id,upload_id,skill,task_type,status,created_at)
          VALUES(?,?,?,?,?,'in_progress',?)`,
      )
        .run(sessionId, userId, uploadId, skill, taskType, nowIso());
      const insert = this.database.prepare(
        'INSERT INTO practice_session_items(session_id,item_id,position) VALUES(?,?,?)',
      );
      rows.forEach((row, index) => insert.run(sessionId, String(row.id), index));
      this.database.exec('COMMIT');
      return { sessionId, count: rows.length };
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  getPracticeSession(sessionId: string, userId: string): PracticeData | null {
    const session = asRow(
      this.database.prepare(
        `SELECT ps.*,COALESCE(NULLIF(u.display_title,''),u.original_name) AS exam_title FROM
          practice_sessions ps JOIN uploads u ON u.id=ps.upload_id WHERE ps.id=? AND ps.user_id=?`,
      ).get(sessionId, userId),
    );
    if (!session) return null;
    const items = asRows(
      this.database.prepare(
        `SELECT i.*,si.position AS session_position,st.title AS stimulus_title,st.content
          AS stimulus_content FROM practice_session_items si JOIN items i ON i.id=si.item_id
          JOIN item_sets its ON its.id=i.item_set_id JOIN stimuli st ON st.id=its.stimulus_id
          WHERE si.session_id=? ORDER BY si.position`,
      ).all(sessionId),
    );
    const attempts = asRows(
      this.database.prepare('SELECT * FROM attempts WHERE session_id=?').all(sessionId),
    );
    return { session: session as never, items: items as never, attempts: attempts as never };
  }

  submitAttempt(
    sessionId: string,
    userId: string,
    expectedItemId: string,
    submittedAnswer: string,
  ): PracticeOutcome | null {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const session = asRow(
        this.database.prepare(
          "SELECT * FROM practice_sessions WHERE id=? AND user_id=? AND status='in_progress'",
        ).get(sessionId, userId),
      );
      if (!session) {
        this.database.exec('ROLLBACK');
        return null;
      }
      const current = asRow(
        this.database.prepare(
          `SELECT i.* FROM practice_session_items si JOIN items i ON i.id=si.item_id WHERE
            si.session_id=? AND si.position=?`,
        ).get(sessionId, Number(session.current_index)),
      );
      if (!current) {
        this.database.prepare(
          "UPDATE practice_sessions SET status='complete',completed_at=? WHERE id=?",
        ).run(nowIso(), sessionId);
        this.database.exec('COMMIT');
        return { complete: true, correct: null, total: 0 };
      }
      if (current.id !== expectedItemId) {
        this.database.exec('ROLLBACK');
        return null;
      }
      const expected = String(current.answer_text ?? '').trim().toLocaleLowerCase();
      const actual = submittedAnswer.trim().toLocaleLowerCase();
      let correct: number | null;
      if (expected && expected.includes(',')) {
        const normalize = (value: string) =>
          value.split(',').map((part) => part.trim()).filter(Boolean).sort().join(',');
        correct = Number(normalize(actual) === normalize(expected));
      } else {
        correct = expected ? Number(actual === expected) : null;
      }
      this.database.prepare(
        `INSERT OR REPLACE INTO attempts(id,session_id,item_id,submitted_answer,
          is_correct,created_at)
          VALUES(?,?,?,?,?,?)`,
      ).run(
        randomUUID(),
        sessionId,
        String(current.id),
        submittedAnswer.slice(0, 500),
        correct,
        nowIso(),
      );
      const nextIndex = Number(session.current_index) + 1;
      const total = Number(
        asRow(
          this.database.prepare(
            'SELECT COUNT(*) AS n FROM practice_session_items WHERE session_id=?',
          ).get(sessionId),
        )?.n ?? 0,
      );
      const complete = nextIndex >= total;
      this.database.prepare(
        'UPDATE practice_sessions SET current_index=?,status=?,completed_at=? WHERE id=?',
      )
        .run(
          nextIndex,
          complete ? 'complete' : 'in_progress',
          complete ? nowIso() : null,
          sessionId,
        );
      this.database.exec('COMMIT');
      return { complete, correct, total, answer_text: current.answer_text as string | null };
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  listHistory(userId: string): Array<Record<string, unknown>> {
    return asRows(
      this.database.prepare(
        `SELECT ps.*,COALESCE(NULLIF(u.display_title,''),u.original_name) AS exam_title,COUNT(a.id)
          AS answered,SUM(CASE WHEN a.is_correct=1 THEN 1 ELSE 0 END) AS correct,SUM(CASE
          WHEN a.is_correct IS NOT NULL THEN 1 ELSE 0 END) AS scored FROM practice_sessions
          ps JOIN uploads u ON u.id=ps.upload_id LEFT JOIN attempts a ON a.session_id=ps.id
          WHERE ps.user_id=? GROUP BY ps.id ORDER BY ps.created_at DESC LIMIT 50`,
      ).all(userId),
    );
  }

  private updateUploadReviewStatus(uploadId: string): void {
    const remaining = Number(
      asRow(
        this.database.prepare(
          "SELECT COUNT(*) AS n FROM items WHERE upload_id=? AND review_status!='approved'",
        ).get(uploadId),
      )?.n ?? 0,
    );
    const total = Number(
      asRow(
        this.database.prepare('SELECT COUNT(*) AS n FROM items WHERE upload_id=?').get(uploadId),
      )?.n ?? 0,
    );
    const status = total > 0 && remaining === 0 ? 'complete' : 'needs_review';
    this.database.prepare('UPDATE uploads SET status=?,updated_at=? WHERE id=?').run(
      status,
      nowIso(),
      uploadId,
    );
  }
}
