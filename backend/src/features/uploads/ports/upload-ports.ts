import type {
  ExamDetail,
  Extraction,
  ReviewInput,
  UploadRecord,
} from '../../../shared/domain/types.js';
import type { Awaitable } from '../../../shared/async.js';

export interface NewUpload {
  id: string;
  analysisAttemptId: string;
  userId: string;
  originalName: string;
  displayTitle: string;
  storedPath: string;
  mediaType: string;
  sizeBytes: number;
  sha256: string;
}

export interface UploadRow extends UploadRecord {
  user_id: string;
  analysis_attempt_id: string;
  analysis_lease_until: number | null;
}

export type AnalysisClaim =
  | { status: 'claimed'; upload: UploadRow }
  | { status: 'busy' }
  | { status: 'stale' };

export interface UploadRepository {
  createUpload(upload: NewUpload): Awaitable<void>;

  getUpload(
    uploadId: string,
    userId: string,
  ): Awaitable<UploadRecord | null>;

  getUploadForWorker(uploadId: string): Awaitable<UploadRow | null>;

  listUploads(userId: string): Awaitable<UploadRecord[]>;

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
  ): Awaitable<boolean>;

  claimAnalysis(
    uploadId: string,
    attemptId: string,
    now: number,
    leaseUntil: number,
  ): Awaitable<AnalysisClaim>;

  listRecoverableAnalysisJobs(
    now: number,
  ): Awaitable<Array<{ uploadId: string; attemptId: string }>>;

  saveAnalysis(
    uploadId: string,
    analysisMethod: string,
    analysisVersion: string,
    extraction: Extraction,
  ): Awaitable<boolean>;

  getExamDetail(
    uploadId: string,
    userId: string,
  ): Awaitable<ExamDetail | null>;

  getItemForOwner(
    itemId: string,
    userId: string,
  ): Awaitable<(Record<string, unknown> & { upload_id: string }) | null>;

  reviewItem(
    itemId: string,
    userId: string,
    input: ReviewInput,
  ): Awaitable<boolean>;

  bulkApproveReviewableItems(
    uploadId: string,
    userId: string,
  ): Awaitable<{ approved: number; skipped: number } | null>;

  addManualItem(
    uploadId: string,
    userId: string,
  ): Awaitable<boolean>;

  deleteUpload(
    uploadId: string,
    userId: string,
  ): Awaitable<UploadRecord | null>;

  retryUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): Awaitable<boolean>;

  retryPreviewUpload(
    uploadId: string,
    userId: string,
    attemptId: string,
  ): Awaitable<boolean>;
}

export interface StoragePort {
  prepare(): Promise<void>;

  saveUpload(
    userId: string,
    uploadId: string,
    extension: string,
    payload: Uint8Array,
  ): Promise<string>;

  readUpload(storedPath: string): Promise<Uint8Array | null>;

  removeUpload(storedPath: string): Promise<void>;

  writePreview(
    userId: string,
    uploadId: string,
    value: unknown,
  ): Promise<void>;

  readPreview(
    userId: string,
    uploadId: string,
  ): Promise<unknown | null>;

  deletePreview(
    userId: string,
    uploadId: string,
  ): Promise<void>;
}

export interface DocumentAnalyzer {
  analyze(
    payload: Uint8Array,
    filename: string,
    mediaType: string,
  ): Promise<{
    provider: string;
    model: string;
    extraction: Extraction;
  }>;
}

export interface AnalysisQueuePort {
  enqueue(uploadId: string, attemptId: string): Awaitable<void>;
}

export interface UploadIdentityPort {
  create(): string;

  sha256(payload: Uint8Array): Promise<string>;
}

export interface UploadValidation {
  extension: '.pdf' | '.docx' | '.png' | '.jpg' | '.jpeg';
  mediaType: string;
  safeName: string;
}

export interface UploadValidator {
  validate(
    filename: string,
    payload: Uint8Array,
  ): UploadValidation;
}
