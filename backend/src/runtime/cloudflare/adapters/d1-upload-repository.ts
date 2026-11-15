import { randomUUID } from 'node:crypto';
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
import type { D1Database, D1PreparedStatement } from '#runtime/cloudflare/bindings.js';
import { D1Executor, isoNow, parseJson, type Row } from './d1-common.js';

export class D1UploadRepository extends D1Executor implements UploadRepository {
  constructor(database: D1Database) {
    super(database);
  }

  async createUpload(upload: NewUpload): Promise<void> {
    const now = isoNow();
    await this.run(
      `INSERT INTO uploads(id,user_id,original_name,display_title,stored_path,
        media_type,size_bytes,sha256,status,analysis_attempt_id,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,'queued',?,?,?)`,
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

  async getUpload(
    uploadId: string,
    userId: string,
  ): Promise<UploadRecord | null> {
    return this.first<UploadRecord>(
      `SELECT u.*,(SELECT COUNT(*) FROM items i WHERE i.upload_id=u.id) AS item_count,(SELECT
        COUNT(*) FROM items i WHERE i.upload_id=u.id AND i.review_status='approved') AS
          approved_count
        FROM uploads u WHERE u.id=? AND u.user_id=?`,
      uploadId,
      userId,
    );
  }

  async getUploadForWorker(uploadId: string): Promise<UploadRow | null> {
    return this.first<UploadRow>(
      'SELECT * FROM uploads WHERE id=?',
      uploadId,
    );
  }

  async listUploads(userId: string): Promise<UploadRecord[]> {
    return this.all<UploadRecord>(
      `SELECT u.*,(SELECT COUNT(*) FROM items i WHERE i.upload_id=u.id) AS item_count,(SELECT
        COUNT(*) FROM items i WHERE i.upload_id=u.id AND i.review_status='approved') AS
          approved_count
        FROM uploads u WHERE u.user_id=? ORDER BY u.created_at DESC`,
      userId,
    );
  }

  async setUploadStatus(
    uploadId: string,
    status: string,
    options: {
      analysisMethod?: string | null;
      analysisVersion?: string | null;
      errorCode?: string | null;
      previewPending?: boolean;
      attemptId?: string;
    } = {},
  ): Promise<boolean> {
    const result = await this.run(
      `UPDATE uploads SET status=?,analysis_method=COALESCE(?,analysis_method),
        analysis_version=COALESCE(?,analysis_version),preview_pending=COALESCE(?,
          preview_pending),analysis_lease_until=CASE
        WHEN ? IN ('needs_review','failed') THEN NULL ELSE analysis_lease_until END,
          error_code=?,updated_at=?
        WHERE id=? AND (? IS NULL OR analysis_attempt_id=?)`,
      status,
      options.analysisMethod ?? null,
      options.analysisVersion ?? null,
      options.previewPending === undefined ? null : Number(options.previewPending),
      status,
      options.errorCode ?? null,
      isoNow(),
      uploadId,
      options.attemptId ?? null,
      options.attemptId ?? null,
    );

    return result.meta.changes > 0;
  }

  async claimAnalysis(
    uploadId: string,
    attemptId: string,
    now: number,
    leaseUntil: number,
  ): Promise<AnalysisClaim> {
    const result = await this.run(
      `UPDATE uploads SET status='processing',analysis_lease_until=? WHERE id=? AND
        analysis_attempt_id=?
        AND (status='queued' OR (status='processing' AND COALESCE(analysis_lease_until,0)<=?))`,
      leaseUntil,
      uploadId,
      attemptId,
      now,
    );

    if (result.meta.changes > 0) {
      const upload = await this.getUploadForWorker(uploadId);
      return upload ? { status: 'claimed', upload } : { status: 'stale' };
    }

    const current = await this.getUploadForWorker(uploadId);
    if (!current || current.analysis_attempt_id !== attemptId) {
      return { status: 'stale' };
    }

    if (
      current.status === 'processing' &&
      Number(current.analysis_lease_until ?? 0) > now
    ) {
      return { status: 'busy' };
    }

    return { status: 'stale' };
  }

  async listRecoverableAnalysisJobs(
    now: number,
  ): Promise<Array<{ uploadId: string; attemptId: string }>> {
    const rows = await this.all<Row>(
      `SELECT id,analysis_attempt_id FROM uploads WHERE status='queued' OR (status='processing'
        AND COALESCE(analysis_lease_until,0)<=?)`,
      now,
    );

    return rows.map((row) => ({
      uploadId: String(row.id),
      attemptId: String(row.analysis_attempt_id),
    }));
  }

  async saveAnalysis(
    uploadId: string,
    analysisMethod: string,
    analysisVersion: string,
    extraction: Extraction,
  ): Promise<boolean> {
    const lock = Math.floor(Date.now() / 1000);
    const statements: D1PreparedStatement[] = [
      this.statement(
        `UPDATE uploads SET status='processing',analysis_lease_until=? WHERE id=? AND
          status='needs_review'
          AND preview_pending=1 AND analysis_lease_until IS NULL`,
        lock,
        uploadId,
      ),
      this.statement(
        `DELETE FROM stimuli WHERE upload_id=? AND EXISTS(SELECT 1 FROM uploads WHERE id=?
          AND status='processing' AND preview_pending=1 AND analysis_lease_until=?)`,
        uploadId,
        uploadId,
        lock,
      ),
    ];

    let setPosition = 0;
    let itemPosition = 0;

    for (const [stimulusPosition, stimulus] of extraction.stimuli.entries()) {
      const stimulusId = randomUUID();
      statements.push(this.statement(
        `INSERT INTO stimuli(id,upload_id,position,kind,title,content,source_ref_json) SELECT
          ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM uploads WHERE id=? AND status='processing'
          AND preview_pending=1 AND analysis_lease_until=?)`,
        stimulusId,
        uploadId,
        stimulusPosition,
        stimulus.kind,
        stimulus.title,
        stimulus.content,
        JSON.stringify(stimulus.source_ref),
        uploadId,
        lock,
      ));

      for (const group of stimulus.groups) {
        const itemSetId = randomUUID();
        statements.push(this.statement(
          `INSERT INTO item_sets(id,upload_id,stimulus_id,position,instructions,source_ref_json)
            SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM uploads WHERE id=? AND status='processing'
            AND preview_pending=1 AND analysis_lease_until=?)`,
          itemSetId,
          uploadId,
          stimulusId,
          setPosition,
          group.instructions,
          JSON.stringify(group.source_ref),
          uploadId,
          lock,
        ));
        setPosition += 1;

        for (const item of group.questions) {
          statements.push(this.statement(
            `INSERT INTO items(id,upload_id,item_set_id,number,position,prompt,
              options_json,answer_text,skill,task_type,review_status,source_ref_json)
              SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM uploads WHERE id=?
              AND status='processing' AND preview_pending=1 AND analysis_lease_until=?)`,
            randomUUID(),
            uploadId,
            itemSetId,
            item.number,
            itemPosition,
            item.prompt,
            JSON.stringify(item.options),
            item.answer_text.trim() || null,
            group.skill,
            group.task_type,
            'needs_review',
            JSON.stringify({
              question: item.source_ref,
              answer: item.answer_source_ref,
            }),
            uploadId,
            lock,
          ));
          itemPosition += 1;
        }
      }
    }

    statements.push(this.statement(
      `UPDATE uploads SET status='needs_review',analysis_method=?,analysis_version=?,
        preview_pending=0,analysis_lease_until=NULL,error_code=NULL,updated_at=?
        WHERE id=? AND status='processing' AND preview_pending=1 AND analysis_lease_until=?`,
      analysisMethod,
      analysisVersion,
      isoNow(),
      uploadId,
      lock,
    ));

    const results = await this.database.batch(statements);
    return (results.at(-1)?.meta.changes ?? 0) > 0;
  }

  async getExamDetail(
    uploadId: string,
    userId: string,
  ): Promise<ExamDetail | null> {
    const upload = await this.first<UploadRecord>(
      'SELECT * FROM uploads WHERE id=? AND user_id=?',
      uploadId,
      userId,
    );
    if (!upload) return null;

    const [stimuli, itemSets, items] = await Promise.all([
      this.all<Row>(
        'SELECT * FROM stimuli WHERE upload_id=? ORDER BY position',
        uploadId,
      ),
      this.all<Row>(
        'SELECT * FROM item_sets WHERE upload_id=? ORDER BY position',
        uploadId,
      ),
      this.all<Row>(
        'SELECT * FROM items WHERE upload_id=? ORDER BY position',
        uploadId,
      ),
    ]);

    return {
      upload,
      stimuli: stimuli as never,
      item_sets: itemSets as never,
      items: items as never,
    };
  }

  async getItemForOwner(
    itemId: string,
    userId: string,
  ): Promise<(Record<string, unknown> & { upload_id: string }) | null> {
    return this.first<Record<string, unknown> & { upload_id: string }>(
      `SELECT i.*,u.user_id FROM items i JOIN uploads u ON u.id=i.upload_id WHERE i.id=?
        AND u.user_id=?`,
      itemId,
      userId,
    );
  }

  async reviewItem(
    itemId: string,
    userId: string,
    input: ReviewInput,
  ): Promise<boolean> {
    const item = await this.getItemForOwner(itemId, userId);
    if (!item) return false;

    const uploadId = String(item.upload_id);
    const status = input.approve ? 'approved' : 'needs_review';
    const results = await this.database.batch([
      this.statement(
        `UPDATE items SET number=?,prompt=?,options_json=?,answer_text=?,skill=?,
          task_type=?,review_status=?
          WHERE id=? AND upload_id=?`,
        input.number.slice(0, 20),
        input.prompt.slice(0, 4000),
        JSON.stringify(input.options),
        input.answer_text?.slice(0, 200) || null,
        input.skill,
        input.task_type,
        status,
        itemId,
        uploadId,
      ),
      this.statement(
        `UPDATE uploads SET status=CASE WHEN (SELECT COUNT(*) FROM items WHERE upload_id=?
          AND review_status!='approved')=0 AND (SELECT COUNT(*) FROM items WHERE upload_id=?)>0
          THEN 'complete' ELSE 'needs_review' END,updated_at=? WHERE id=? AND preview_pending=0`,
        uploadId,
        uploadId,
        isoNow(),
        uploadId,
      ),
    ]);

    return (results[0]?.meta.changes ?? 0) > 0;
  }

  async bulkApproveReviewableItems(
    uploadId: string,
    userId: string,
  ): Promise<{ approved: number; skipped: number } | null> {
    const upload = await this.first<Row>(
      'SELECT id,preview_pending FROM uploads WHERE id=? AND user_id=?',
      uploadId,
      userId,
    );
    if (!upload || Number(upload.preview_pending) === 1) return null;

    const rows = await this.all<Row>(
      `SELECT id,prompt,options_json,answer_text,skill,task_type FROM items WHERE upload_id=?
        AND review_status='needs_review' ORDER BY position`,
      uploadId,
    );
    const approvable: Row[] = [];
    let skipped = 0;

    for (const row of rows) {
      if (
        approvalIssue(
          row.prompt,
          parseJson(row.options_json),
          row.answer_text,
          row.skill,
          row.task_type,
        )
      ) {
        skipped += 1;
      } else {
        approvable.push(row);
      }
    }

    const statements = approvable.map((row) =>
      this.statement(
        `UPDATE items SET review_status='approved' WHERE id=? AND upload_id=? AND
          review_status='needs_review'
          AND prompt=? AND options_json=? AND answer_text IS ? AND skill=? AND task_type=?`,
        String(row.id),
        uploadId,
        row.prompt,
        row.options_json,
        row.answer_text ?? null,
        row.skill,
        row.task_type,
      )
    );
    statements.push(this.statement(
      `UPDATE uploads SET status=CASE WHEN (SELECT COUNT(*) FROM items WHERE upload_id=?
        AND review_status!='approved')=0 AND (SELECT COUNT(*) FROM items WHERE upload_id=?)>0
        THEN 'complete' ELSE 'needs_review' END,updated_at=? WHERE id=?`,
      uploadId,
      uploadId,
      isoNow(),
      uploadId,
    ));

    const results = await this.database.batch(statements);
    const approved = results
      .slice(0, approvable.length)
      .reduce((count, result) => count + result.meta.changes, 0);

    return { approved, skipped: skipped + approvable.length - approved };
  }

  async addManualItem(uploadId: string, userId: string): Promise<boolean> {
    const stimulusId = randomUUID();
    const itemSetId = randomUUID();
    const itemId = randomUUID();
    const results = await this.database.batch([
      this.statement(
        `INSERT INTO stimuli(id,upload_id,position,kind,title,content,source_ref_json) SELECT
          ?,?,0,'document_section','Uploaded content','','{}' WHERE EXISTS(SELECT 1 FROM
          uploads WHERE id=? AND user_id=?) AND NOT EXISTS(SELECT 1 FROM stimuli WHERE
            upload_id=?)`,
        stimulusId,
        uploadId,
        uploadId,
        userId,
        uploadId,
      ),
      this.statement(
        `INSERT INTO item_sets(id,upload_id,stimulus_id,position,instructions,source_ref_json)
          SELECT ?,?,st.id,(SELECT COALESCE(MAX(position),-1)+1 FROM item_sets WHERE
            upload_id=?),'','{}'
          FROM stimuli st WHERE st.upload_id=? AND NOT EXISTS(SELECT 1 FROM item_sets WHERE
          upload_id=?) AND EXISTS(SELECT 1 FROM uploads WHERE id=? AND user_id=?) ORDER BY
          st.position LIMIT 1`,
        itemSetId,
        uploadId,
        uploadId,
        uploadId,
        uploadId,
        uploadId,
        userId,
      ),
      this.statement(
        `INSERT INTO items(id,upload_id,item_set_id,number,position,prompt,options_json,
          answer_text,skill,task_type,review_status,source_ref_json)
          SELECT ?,?,its.id,CAST((SELECT COALESCE(MAX(position),-1)+2 FROM items WHERE upload_id=?)
          AS TEXT),(SELECT COALESCE(MAX(position),-1)+1 FROM items WHERE upload_id=?),'',
            '[]',NULL,'unknown','unknown','needs_review','{}'
          FROM item_sets its WHERE its.upload_id=? AND EXISTS(SELECT 1 FROM uploads WHERE
          id=? AND user_id=?) ORDER BY its.position LIMIT 1`,
        itemId,
        uploadId,
        uploadId,
        uploadId,
        uploadId,
        uploadId,
        userId,
      ),
      this.statement(
        `UPDATE uploads SET status='needs_review',updated_at=? WHERE id=? AND user_id=? AND
          EXISTS(SELECT 1 FROM items WHERE id=? AND upload_id=?)`,
        isoNow(),
        uploadId,
        userId,
        itemId,
        uploadId,
      ),
    ]);

    return (results[2]?.meta.changes ?? 0) > 0;
  }

  async deleteUpload(
    uploadId: string,
    userId: string,
  ): Promise<UploadRecord | null> {
    const upload = await this.first<UploadRecord>(
      'SELECT * FROM uploads WHERE id=? AND user_id=?',
      uploadId,
      userId,
    );
    if (!upload) return null;

    const result = await this.run(
      'DELETE FROM uploads WHERE id=? AND user_id=?',
      uploadId,
      userId,
    );

    return result.meta.changes > 0 ? upload : null;
  }

  async retryUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): Promise<boolean> {
    const results = await this.database.batch([
      this.statement(
        `DELETE FROM stimuli WHERE upload_id=? AND EXISTS(SELECT 1 FROM uploads WHERE id=?
          AND user_id=? AND status='failed')`,
        uploadId,
        uploadId,
        userId,
      ),
      this.statement(
        `UPDATE uploads SET status='queued',analysis_method=NULL,analysis_version='',
          preview_pending=0,analysis_attempt_id=?,analysis_lease_until=NULL,
            error_code=NULL,updated_at=?
          WHERE id=? AND user_id=? AND status='failed'`,
        attemptId,
        isoNow(),
        uploadId,
        userId,
      ),
    ]);

    return (results[1]?.meta.changes ?? 0) > 0;
  }

  async retryPreviewUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): Promise<boolean> {
    const result = await this.run(
      `UPDATE uploads SET status='queued',analysis_method=NULL,analysis_version='',
        preview_pending=0,analysis_attempt_id=?,analysis_lease_until=NULL,
          error_code=NULL,updated_at=?
        WHERE id=? AND user_id=? AND status='needs_review' AND preview_pending=1`,
      attemptId,
      isoNow(),
      uploadId,
      userId,
    );

    return result.meta.changes > 0;
  }
}
