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
import type { IamRepository, RefreshTokenRecord } from '#features/iam/ports/iam-ports.js';
import type { PracticeRepository } from '#features/practice/ports/practice-ports.js';
import type {
  AnalysisClaim,
  NewUpload,
  UploadRepository,
  UploadRow,
} from '#features/uploads/ports/upload-ports.js';
import type { D1Database } from '#runtime/cloudflare/bindings.js';
import { D1IamRepository } from './d1-iam-repository.js';
import { D1UploadRepository } from './d1-upload-repository.js';
import { D1PracticeRepository } from './d1-practice-repository.js';

export class D1PlatformRepository implements IamRepository, UploadRepository, PracticeRepository {
  private readonly iam: D1IamRepository;
  private readonly uploads: D1UploadRepository;
  private readonly practice: D1PracticeRepository;

  constructor(database: D1Database) {
    this.iam = new D1IamRepository(database);
    this.uploads = new D1UploadRepository(database);
    this.practice = new D1PracticeRepository(database);
  }

  // IAM Repository implementation
  async createUser(
    email: string,
    displayName: string,
    passwordHash: string,
  ): Promise<string> {
    return this.iam.createUser(email, displayName, passwordHash);
  }

  async getUserByEmail(email: string): Promise<Account | null> {
    return this.iam.getUserByEmail(email);
  }

  async getUser(userId: string): Promise<User | null> {
    return this.iam.getUser(userId);
  }

  async createRefreshToken(
    tokenHash: string,
    userId: string,
    familyId: string,
    expiresAt: number,
  ): Promise<void> {
    return this.iam.createRefreshToken(tokenHash, userId, familyId, expiresAt);
  }

  async findRefreshToken(
    tokenHash: string,
    now: number,
  ): Promise<RefreshTokenRecord | null> {
    return this.iam.findRefreshToken(tokenHash, now);
  }

  async rotateRefreshToken(
    tokenHash: string,
    replacementHash: string,
    now: number,
  ): Promise<boolean> {
    return this.iam.rotateRefreshToken(tokenHash, replacementHash, now);
  }

  async revokeRefreshTokenFamily(
    tokenHash: string,
    now: number,
  ): Promise<void> {
    return this.iam.revokeRefreshTokenFamily(tokenHash, now);
  }

  async deleteExpiredRefreshTokens(now: number): Promise<void> {
    return this.iam.deleteExpiredRefreshTokens(now);
  }

  // Upload Repository implementation
  async createUpload(upload: NewUpload): Promise<void> {
    return this.uploads.createUpload(upload);
  }

  async getUpload(
    uploadId: string,
    userId: string,
  ): Promise<UploadRecord | null> {
    return this.uploads.getUpload(uploadId, userId);
  }

  async getUploadForWorker(uploadId: string): Promise<UploadRow | null> {
    return this.uploads.getUploadForWorker(uploadId);
  }

  async listUploads(userId: string): Promise<UploadRecord[]> {
    return this.uploads.listUploads(userId);
  }

  async setUploadStatus(
    uploadId: string,
    status: string,
    options?: {
      analysisMethod?: string | null;
      analysisVersion?: string | null;
      errorCode?: string | null;
      previewPending?: boolean;
      attemptId?: string;
    },
  ): Promise<boolean> {
    return this.uploads.setUploadStatus(uploadId, status, options);
  }

  async claimAnalysis(
    uploadId: string,
    attemptId: string,
    now: number,
    leaseUntil: number,
  ): Promise<AnalysisClaim> {
    return this.uploads.claimAnalysis(uploadId, attemptId, now, leaseUntil);
  }

  async listRecoverableAnalysisJobs(
    now: number,
  ): Promise<Array<{ uploadId: string; attemptId: string }>> {
    return this.uploads.listRecoverableAnalysisJobs(now);
  }

  async saveAnalysis(
    uploadId: string,
    analysisMethod: string,
    analysisVersion: string,
    extraction: Extraction,
  ): Promise<boolean> {
    return this.uploads.saveAnalysis(uploadId, analysisMethod, analysisVersion, extraction);
  }

  async getExamDetail(
    uploadId: string,
    userId: string,
  ): Promise<ExamDetail | null> {
    return this.uploads.getExamDetail(uploadId, userId);
  }

  async getItemForOwner(
    itemId: string,
    userId: string,
  ): Promise<(Record<string, unknown> & { upload_id: string }) | null> {
    return this.uploads.getItemForOwner(itemId, userId);
  }

  async reviewItem(
    itemId: string,
    userId: string,
    input: ReviewInput,
  ): Promise<boolean> {
    return this.uploads.reviewItem(itemId, userId, input);
  }

  async bulkApproveReviewableItems(
    uploadId: string,
    userId: string,
  ): Promise<{ approved: number; skipped: number } | null> {
    return this.uploads.bulkApproveReviewableItems(uploadId, userId);
  }

  async addManualItem(uploadId: string, userId: string): Promise<boolean> {
    return this.uploads.addManualItem(uploadId, userId);
  }

  async deleteUpload(
    uploadId: string,
    userId: string,
  ): Promise<UploadRecord | null> {
    return this.uploads.deleteUpload(uploadId, userId);
  }

  async retryUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): Promise<boolean> {
    return this.uploads.retryUpload(uploadId, userId, attemptId);
  }

  async retryPreviewUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): Promise<boolean> {
    return this.uploads.retryPreviewUpload(uploadId, userId, attemptId);
  }

  // Practice Repository implementation
  async listReadyUploads(
    userId: string,
  ): Promise<Array<Record<string, unknown>>> {
    return this.practice.listReadyUploads(userId);
  }

  async listReadyFilters(
    userId: string,
  ): Promise<Array<{ upload_id: string; skill: string; task_type: string }>> {
    return this.practice.listReadyFilters(userId);
  }

  async createPracticeSession(
    userId: string,
    uploadId: string,
    skill: string,
    taskType: string,
  ): Promise<{ sessionId: string; count: number } | null> {
    return this.practice.createPracticeSession(userId, uploadId, skill, taskType);
  }

  async getPracticeSession(
    sessionId: string,
    userId: string,
  ): Promise<PracticeData | null> {
    return this.practice.getPracticeSession(sessionId, userId);
  }

  async submitAttempt(
    sessionId: string,
    userId: string,
    expectedItemId: string,
    submittedAnswer: string,
  ): Promise<PracticeOutcome | null> {
    return this.practice.submitAttempt(sessionId, userId, expectedItemId, submittedAnswer);
  }

  async listHistory(
    userId: string,
  ): Promise<Array<Record<string, unknown>>> {
    return this.practice.listHistory(userId);
  }
}
