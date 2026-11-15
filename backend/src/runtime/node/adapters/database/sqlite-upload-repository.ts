import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { approvalIssue } from '#shared/domain/review.js';
import type {
  ExamDetail,
  Extraction,
  ReviewInput,
  UploadRecord,
} from '#shared/domain/types.js';
import type {
  AnalysisClaim,
  NewUpload,
  UploadRepository,
  UploadRow,
} from '#features/uploads/ports/upload-ports.js';
import { asRow, asRows, nowIso, type Row, safeJson } from './sqlite-common.js';

export class SqliteUploadRepository implements UploadRepository {
  constructor(private readonly database: DatabaseSync) {}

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
    return row ? (row as unknown as UploadRecord) : null;
  }

  getUploadForWorker(uploadId: string): UploadRow | null {
    const row = asRow(this.database.prepare('SELECT * FROM uploads WHERE id=?').get(uploadId));
    return row ? (row as unknown as UploadRow) : null;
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

  setUploadStatus(
    uploadId: string,
    status: string,
    options: {
      analysisMethod?: string | null;
      analysisVersion?: string | null;
      errorCode?: string | null;
      previewPending?: boolean;
      attemptId?: string;
    } = {},
  ): boolean {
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

  claimAnalysis(
    uploadId: string,
    attemptId: string,
    now: number,
    leaseUntil: number,
  ): AnalysisClaim {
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
    return row ? (row as Record<string, unknown> & { upload_id: string }) : null;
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
        ).run(stimulusId, uploadId);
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
        ).run(itemSetId, uploadId, String(stimulus.id), nextSetPosition);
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
      ).run(randomUUID(), uploadId, String(itemSet.id), String(nextPosition + 1), nextPosition);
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
