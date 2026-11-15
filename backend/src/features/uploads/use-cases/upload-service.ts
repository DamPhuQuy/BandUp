import type { User } from '#shared/domain/types.js';
import type { Settings } from '#shared/settings.js';
import type {
  AnalysisQueuePort,
  DocumentAnalyzer,
  StoragePort,
  UploadIdentityPort,
  UploadRepository,
  UploadValidator,
} from '#features/uploads/ports/upload-ports.js';
import { UploadDocumentService } from './upload-document-service.js';
import { ExamPreviewService } from './exam-preview-service.js';
import { ExamItemService } from './exam-item-service.js';

export {
  ANALYSIS_VERSION,
  ALLOWED_SKILLS,
  ALLOWED_TASK_TYPES,
  UUID_PATTERN,
} from './upload-service-common.js';

export class UploadService {
  private readonly documentService: UploadDocumentService;
  private readonly previewService: ExamPreviewService;
  private readonly itemService: ExamItemService;

  constructor(
    repository: UploadRepository,
    storage: StoragePort,
    queue: AnalysisQueuePort,
    _analyzer: DocumentAnalyzer,
    uploadValidator: UploadValidator,
    identifiers: UploadIdentityPort,
    settings: Settings,
  ) {
    this.documentService = new UploadDocumentService(
      repository,
      storage,
      queue,
      uploadValidator,
      identifiers,
      settings,
    );
    this.previewService = new ExamPreviewService(
      repository,
      storage,
      queue,
      identifiers,
    );
    this.itemService = new ExamItemService(
      repository,
      this.previewService,
    );
  }

  // Document Management Slices
  list(userId: string) {
    return this.documentService.list(userId);
  }

  create(
    user: User,
    input: {
      filename: string;
      payload: Uint8Array;
      title: string;
      consent: boolean;
    },
  ) {
    return this.documentService.create(user, input);
  }

  source(userId: string, uploadId: string) {
    return this.documentService.source(userId, uploadId);
  }

  delete(userId: string, uploadId: string): Promise<void> {
    return this.documentService.delete(userId, uploadId);
  }

  // Preview Slices
  confirmPreview(
    userId: string,
    uploadId: string,
    confirmed: boolean,
  ): Promise<void> {
    return this.previewService.confirmPreview(userId, uploadId, confirmed);
  }

  retry(
    userId: string,
    uploadId: string,
    previewRetry = false,
  ): Promise<void> {
    return this.previewService.retry(userId, uploadId, previewRetry);
  }

  // Exam Item Slices
  detail(userId: string, uploadId: string): Promise<Record<string, unknown>> {
    return this.itemService.detail(userId, uploadId);
  }

  addManualItem(userId: string, uploadId: string): Promise<void> {
    return this.itemService.addManualItem(userId, uploadId);
  }

  bulkApprove(
    userId: string,
    uploadId: string,
  ): Promise<{ approved: number; skipped: number }> {
    return this.itemService.bulkApprove(userId, uploadId);
  }

  reviewItem(
    userId: string,
    itemId: string,
    body: Record<string, unknown>,
  ): Promise<{ uploadId: string; notice: string }> {
    return this.itemService.reviewItem(userId, itemId, body);
  }
}
