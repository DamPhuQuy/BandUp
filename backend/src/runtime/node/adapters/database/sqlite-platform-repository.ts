import { chmod, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  Account,
  ExamDetail,
  Extraction,
  PracticeData,
  PracticeOutcome,
  ReviewInput,
  UploadRecord,
  User,
} from '#shared/domain/types.js';
import type {
  IamRepository,
  RefreshTokenRecord,
} from '#features/iam/ports/iam-ports.js';
import type {
  AnalysisClaim,
  NewUpload,
  UploadRepository,
  UploadRow,
} from '#features/uploads/ports/upload-ports.js';
import type { PracticeRepository } from '#features/practice/ports/practice-ports.js';
import type { NodeSettings } from '#runtime/node/settings.js';
import { initializeDatabaseSchema } from './sqlite-common.js';
import { SqliteIamRepository } from './sqlite-iam-repository.js';
import { SqliteUploadRepository } from './sqlite-upload-repository.js';
import { SqlitePracticeRepository } from './sqlite-practice-repository.js';

export class SQLitePlatformRepository
  implements IamRepository, UploadRepository, PracticeRepository {
  private readonly iam: SqliteIamRepository;
  private readonly uploads: SqliteUploadRepository;
  private readonly practice: SqlitePracticeRepository;

  private constructor(private readonly database: DatabaseSync) {
    this.iam = new SqliteIamRepository(database);
    this.uploads = new SqliteUploadRepository(database);
    this.practice = new SqlitePracticeRepository(database);
  }

  static async open(settings: NodeSettings): Promise<SQLitePlatformRepository> {
    await mkdir(settings.dataDir, { recursive: true, mode: 0o700 });
    const databasePath = path.join(settings.dataDir, 'learning-platform.sqlite3');
    const database = new DatabaseSync(databasePath, { timeout: 10_000 });
    database.exec(
      'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 10000; PRAGMA journal_mode = WAL;',
    );
    const repository = new SQLitePlatformRepository(database);
    initializeDatabaseSchema(database);
    await chmod(databasePath, 0o600).catch(() => undefined);
    return repository;
  }

  close(): void {
    this.database.close();
  }

  // IAM Repository implementation
  createUser(email: string, displayName: string, passwordHash: string): string {
    return this.iam.createUser(email, displayName, passwordHash);
  }

  getUserByEmail(email: string): Account | null {
    return this.iam.getUserByEmail(email);
  }

  getUser(userId: string): User | null {
    return this.iam.getUser(userId);
  }

  createRefreshToken(
    tokenHash: string,
    userId: string,
    familyId: string,
    expiresAt: number,
  ): void {
    return this.iam.createRefreshToken(tokenHash, userId, familyId, expiresAt);
  }

  findRefreshToken(
    tokenHash: string,
    now: number,
  ): RefreshTokenRecord | null {
    return this.iam.findRefreshToken(tokenHash, now);
  }

  rotateRefreshToken(
    tokenHash: string,
    replacementHash: string,
    now: number,
  ): boolean {
    return this.iam.rotateRefreshToken(tokenHash, replacementHash, now);
  }

  revokeRefreshTokenFamily(tokenHash: string, now: number): void {
    return this.iam.revokeRefreshTokenFamily(tokenHash, now);
  }

  deleteExpiredRefreshTokens(now: number): void {
    return this.iam.deleteExpiredRefreshTokens(now);
  }

  // Upload Repository implementation
  createUpload(upload: NewUpload): void {
    return this.uploads.createUpload(upload);
  }

  getUpload(uploadId: string, userId: string): UploadRecord | null {
    return this.uploads.getUpload(uploadId, userId);
  }

  getUploadForWorker(uploadId: string): UploadRow | null {
    return this.uploads.getUploadForWorker(uploadId);
  }

  listUploads(userId: string): UploadRecord[] {
    return this.uploads.listUploads(userId);
  }

  setUploadStatus(
    uploadId: string,
    status: string,
    options?: {
      analysisMethod?: string | null;
      analysisVersion?: string | null;
      errorCode?: string | null;
      previewPending?: boolean;
      attemptId?: string;
    },
  ): boolean {
    return this.uploads.setUploadStatus(uploadId, status, options);
  }

  claimAnalysis(
    uploadId: string,
    attemptId: string,
    now: number,
    leaseUntil: number,
  ): AnalysisClaim {
    return this.uploads.claimAnalysis(uploadId, attemptId, now, leaseUntil);
  }

  listRecoverableAnalysisJobs(
    now: number,
  ): Array<{ uploadId: string; attemptId: string }> {
    return this.uploads.listRecoverableAnalysisJobs(now);
  }

  saveAnalysis(
    uploadId: string,
    analysisMethod: string,
    analysisVersion: string,
    extraction: Extraction,
  ): boolean {
    return this.uploads.saveAnalysis(uploadId, analysisMethod, analysisVersion, extraction);
  }

  getExamDetail(uploadId: string, userId: string): ExamDetail | null {
    return this.uploads.getExamDetail(uploadId, userId);
  }

  getItemForOwner(
    itemId: string,
    userId: string,
  ): (Record<string, unknown> & { upload_id: string }) | null {
    return this.uploads.getItemForOwner(itemId, userId);
  }

  reviewItem(itemId: string, userId: string, input: ReviewInput): boolean {
    return this.uploads.reviewItem(itemId, userId, input);
  }

  bulkApproveReviewableItems(
    uploadId: string,
    userId: string,
  ): { approved: number; skipped: number } | null {
    return this.uploads.bulkApproveReviewableItems(uploadId, userId);
  }

  addManualItem(uploadId: string, userId: string): boolean {
    return this.uploads.addManualItem(uploadId, userId);
  }

  deleteUpload(uploadId: string, userId: string): UploadRecord | null {
    return this.uploads.deleteUpload(uploadId, userId);
  }

  retryUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): boolean {
    return this.uploads.retryUpload(uploadId, userId, attemptId);
  }

  retryPreviewUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): boolean {
    return this.uploads.retryPreviewUpload(uploadId, userId, attemptId);
  }

  // Practice Repository implementation
  listReadyUploads(userId: string): Array<Record<string, unknown>> {
    return this.practice.listReadyUploads(userId);
  }

  listReadyFilters(
    userId: string,
  ): Array<{ upload_id: string; skill: string; task_type: string }> {
    return this.practice.listReadyFilters(userId);
  }

  createPracticeSession(
    userId: string,
    uploadId: string,
    skill: string,
    taskType: string,
  ): { sessionId: string; count: number } | null {
    return this.practice.createPracticeSession(userId, uploadId, skill, taskType);
  }

  getPracticeSession(sessionId: string, userId: string): PracticeData | null {
    return this.practice.getPracticeSession(sessionId, userId);
  }

  submitAttempt(
    sessionId: string,
    userId: string,
    expectedItemId: string,
    submittedAnswer: string,
  ): PracticeOutcome | null {
    return this.practice.submitAttempt(sessionId, userId, expectedItemId, submittedAnswer);
  }

  listHistory(userId: string): Array<Record<string, unknown>> {
    return this.practice.listHistory(userId);
  }
}
