import type { PracticeData, PracticeOutcome } from '../../../shared/domain/types.js';
import type { Awaitable } from '../../../shared/async.js';

export interface PracticeRepository {
  listReadyUploads(
    userId: string,
  ): Awaitable<Array<Record<string, unknown>>>;

  listReadyFilters(
    userId: string,
  ): Awaitable<
    Array<{
      upload_id: string;
      skill: string;
      task_type: string;
    }>
  >;

  createPracticeSession(
    userId: string,
    uploadId: string,
    skill: string,
    taskType: string,
  ): Awaitable<{ sessionId: string; count: number } | null>;

  getPracticeSession(
    sessionId: string,
    userId: string,
  ): Awaitable<PracticeData | null>;

  submitAttempt(
    sessionId: string,
    userId: string,
    expectedItemId: string,
    submittedAnswer: string,
  ): Awaitable<PracticeOutcome | null>;

  listHistory(
    userId: string,
  ): Awaitable<Array<Record<string, unknown>>>;
}
