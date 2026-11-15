import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { PracticeData, PracticeOutcome } from '#shared/domain/types.js';
import type { PracticeRepository } from '#features/practice/ports/practice-ports.js';
import { asRow, asRows, nowIso } from './sqlite-common.js';

export class SqlitePracticeRepository implements PracticeRepository {
  constructor(private readonly database: DatabaseSync) {}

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

  listReadyFilters(
    userId: string,
  ): Array<{ upload_id: string; skill: string; task_type: string }> {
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
      ).run(sessionId, userId, uploadId, skill, taskType, nowIso());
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
      ).run(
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
}
