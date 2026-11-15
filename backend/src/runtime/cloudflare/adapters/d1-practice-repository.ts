import { randomUUID } from 'node:crypto';
import type { PracticeData, PracticeOutcome } from '#shared/domain/types.js';
import type { PracticeRepository } from '#features/practice/ports/practice-ports.js';
import type { D1Database, D1PreparedStatement } from '#runtime/cloudflare/bindings.js';
import { D1Executor, isoNow, type Row } from './d1-common.js';

export class D1PracticeRepository extends D1Executor implements PracticeRepository {
  constructor(database: D1Database) {
    super(database);
  }

  async listReadyUploads(
    userId: string,
  ): Promise<Array<Record<string, unknown>>> {
    return this.all(
      `SELECT u.id,u.original_name,COALESCE(NULLIF(u.display_title,''),u.original_name) AS
        display_title,u.created_at,COUNT(i.id) AS item_count FROM uploads u JOIN items i
        ON i.upload_id=u.id WHERE u.user_id=? AND u.status='complete' AND i.review_status='approved'
        GROUP BY u.id ORDER BY u.created_at DESC`,
      userId,
    );
  }

  async listReadyFilters(
    userId: string,
  ): Promise<Array<{ upload_id: string; skill: string; task_type: string }>> {
    return this.all(
      `SELECT DISTINCT u.id AS upload_id,i.skill,i.task_type FROM items i JOIN uploads u
        ON u.id=i.upload_id WHERE u.user_id=? AND u.status='complete' AND i.review_status='approved'
        ORDER BY i.skill,i.task_type,u.id`,
      userId,
    );
  }

  async createPracticeSession(
    userId: string,
    uploadId: string,
    skill: string,
    taskType: string,
  ): Promise<{ sessionId: string; count: number } | null> {
    const matchingItems = await this.all<Row>(
      `SELECT id FROM items WHERE upload_id=? AND review_status='approved' AND skill=? AND
        task_type=? ORDER BY position`,
      uploadId,
      skill,
      taskType,
    );
    if (matchingItems.length === 0) return null;

    const owner = await this.first<Row>(
      "SELECT id FROM uploads WHERE id=? AND user_id=? AND status='complete'",
      uploadId,
      userId,
    );
    if (!owner) return null;

    const sessionId = randomUUID();
    const now = isoNow();
    const statements: D1PreparedStatement[] = [
      this.statement(
        `INSERT INTO practice_sessions(id,user_id,upload_id,skill,task_type,status,created_at)
          SELECT ?,?,?,?,?,'in_progress',? WHERE EXISTS(SELECT 1 FROM uploads WHERE id=?
          AND user_id=? AND status='complete')`,
        sessionId,
        userId,
        uploadId,
        skill,
        taskType,
        now,
        uploadId,
        userId,
      ),
    ];

    for (const [position, row] of matchingItems.entries()) {
      statements.push(
        this.statement(
          `INSERT INTO practice_session_items(session_id,item_id,position) SELECT ?,?,?
            WHERE EXISTS(SELECT 1 FROM practice_sessions WHERE id=? AND user_id=? AND
              status='in_progress')`,
          sessionId,
          String(row.id),
          position,
          sessionId,
          userId,
        ),
      );
    }

    const results = await this.database.batch(statements);
    const sessionCreated = (results[0]?.meta.changes ?? 0) > 0;
    if (!sessionCreated) return null;

    return { sessionId, count: matchingItems.length };
  }

  async getPracticeSession(
    sessionId: string,
    userId: string,
  ): Promise<PracticeData | null> {
    const session = await this.first<Row>(
      `SELECT ps.*,COALESCE(NULLIF(u.display_title,''),u.original_name) AS exam_title FROM
        practice_sessions ps JOIN uploads u ON u.id=ps.upload_id WHERE ps.id=? AND ps.user_id=?`,
      sessionId,
      userId,
    );
    if (!session) return null;

    const [items, attempts] = await Promise.all([
      this.all<Row>(
        `SELECT i.*,si.position AS session_position,st.title AS stimulus_title,st.content AS
          stimulus_content FROM practice_session_items si JOIN items i ON i.id=si.item_id
          JOIN item_sets its ON its.id=i.item_set_id JOIN stimuli st ON st.id=its.stimulus_id
          WHERE si.session_id=? ORDER BY si.position`,
        sessionId,
      ),
      this.all<Row>(
        'SELECT * FROM attempts WHERE session_id=?',
        sessionId,
      ),
    ]);

    return {
      session: session as never,
      items: items as never,
      attempts: attempts as never,
    };
  }

  async submitAttempt(
    sessionId: string,
    userId: string,
    expectedItemId: string,
    submittedAnswer: string,
  ): Promise<PracticeOutcome | null> {
    const session = await this.first<Row>(
      "SELECT * FROM practice_sessions WHERE id=? AND user_id=? AND status='in_progress'",
      sessionId,
      userId,
    );
    if (!session) return null;

    const currentIndex = Number(session.current_index);
    const current = await this.first<Row>(
      `SELECT i.* FROM practice_session_items si JOIN items i ON i.id=si.item_id WHERE
        si.session_id=?
        AND si.position=?`,
      sessionId,
      currentIndex,
    );

    if (!current) {
      await this.run(
        `UPDATE practice_sessions SET status='complete',completed_at=? WHERE id=? AND user_id=?
          AND current_index=? AND status='in_progress'`,
        isoNow(),
        sessionId,
        userId,
        currentIndex,
      );
      return { complete: true, correct: null, total: 0 };
    }

    if (current.id !== expectedItemId) return null;

    const expected = String(current.answer_text ?? '').trim().toLowerCase();
    const actual = submittedAnswer.trim().toLowerCase();
    const correct = calculateCorrectness(actual, expected);
    const attemptId = randomUUID();
    const totalRow = await this.first<Row>(
      'SELECT COUNT(*) AS n FROM practice_session_items WHERE session_id=?',
      sessionId,
    );
    const total = Number(totalRow?.n ?? 0);
    const nextIndex = currentIndex + 1;
    const complete = nextIndex >= total;
    const completedAt = complete ? isoNow() : null;

    const results = await this.database.batch([
      this.statement(
        `INSERT INTO attempts(id,session_id,item_id,submitted_answer,is_correct,created_at)
          SELECT ?,?,?,?,?,? FROM practice_sessions ps JOIN practice_session_items si ON
          si.session_id=ps.id AND si.item_id=? AND si.position=? WHERE ps.id=? AND ps.user_id=?
          AND ps.status='in_progress' AND ps.current_index=?`,
        attemptId,
        sessionId,
        expectedItemId,
        submittedAnswer.slice(0, 500),
        correct,
        isoNow(),
        expectedItemId,
        currentIndex,
        sessionId,
        userId,
        currentIndex,
      ),
      this.statement(
        `UPDATE practice_sessions SET current_index=?,status=?,completed_at=? WHERE id=?
          AND user_id=? AND status='in_progress' AND current_index=? AND EXISTS(SELECT 1
          FROM attempts WHERE id=? AND session_id=? AND item_id=?)`,
        nextIndex,
        complete ? 'complete' : 'in_progress',
        completedAt,
        sessionId,
        userId,
        currentIndex,
        attemptId,
        sessionId,
        expectedItemId,
      ),
    ]);

    if ((results[1]?.meta.changes ?? 0) === 0) return null;

    return {
      complete,
      correct,
      total,
      answer_text: current.answer_text as string | null,
    };
  }

  async listHistory(
    userId: string,
  ): Promise<Array<Record<string, unknown>>> {
    return this.all(
      `SELECT ps.*,COALESCE(NULLIF(u.display_title,''),u.original_name) AS exam_title,COUNT(a.id)
        AS answered,SUM(CASE WHEN a.is_correct=1 THEN 1 ELSE 0 END) AS correct,SUM(CASE WHEN
        a.is_correct IS NOT NULL THEN 1 ELSE 0 END) AS scored FROM practice_sessions ps JOIN
        uploads u ON u.id=ps.upload_id LEFT JOIN attempts a ON a.session_id=ps.id WHERE ps.user_id=?
        GROUP BY ps.id ORDER BY ps.created_at DESC LIMIT 50`,
      userId,
    );
  }
}

function calculateCorrectness(
  actual: string,
  expected: string,
): number | null {
  if (!expected) return null;

  if (expected.includes(',')) {
    const normalize = (value: string) =>
      value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .sort()
        .join(',');

    return Number(normalize(actual) === normalize(expected));
  }

  return Number(actual === expected);
}
