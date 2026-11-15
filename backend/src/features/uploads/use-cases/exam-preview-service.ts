import { AppError } from '#shared/errors.js';
import type {
  Extraction,
  PreviewEnvelope,
  UploadRecord,
} from '#shared/domain/types.js';
import { validateExtraction } from '#shared/domain/extraction.js';
import type {
  AnalysisQueuePort,
  StoragePort,
  UploadIdentityPort,
  UploadRepository,
} from '#features/uploads/ports/upload-ports.js';
import {
  ANALYSIS_VERSION,
  assertId,
  publicUpload,
} from './upload-service-common.js';

export class ExamPreviewService {
  constructor(
    private readonly repository: UploadRepository,
    private readonly storage: StoragePort,
    private readonly queue: AnalysisQueuePort,
    private readonly identifiers: UploadIdentityPort,
  ) {}

  async previewDetail(
    userId: string,
    uploadId: string,
    upload: UploadRecord,
  ): Promise<Record<string, unknown>> {
    try {
      const rawPreview = await this.storage.readPreview(userId, uploadId);
      if (!rawPreview) {
        return {
          upload: publicUpload(upload),
          mode: 'preview_recovery',
          recoveryReason:
            'Preview chưa được lưu hoặc không còn đọc được. Chạy lại phân tích để tạo preview mới.',
        };
      }

      return {
        upload: publicUpload(upload),
        mode: 'preview',
        preview: this.validatePreview(rawPreview),
      };
    } catch {
      return {
        upload: publicUpload(upload),
        mode: 'preview_recovery',
        recoveryReason: 'Không thể đọc kết quả phân tích. Chạy lại phân tích để tạo preview mới.',
      };
    }
  }

  async confirmPreview(
    userId: string,
    uploadId: string,
    confirmed: boolean,
  ): Promise<void> {
    assertId(uploadId, 'Đề không tồn tại.');

    if (!confirmed) {
      throw new AppError(
        'Đánh dấu xác nhận sau khi rà soát kết quả.',
        400,
        'preview_confirmation_required',
      );
    }

    const upload = await this.repository.getUpload(uploadId, userId);
    if (!upload) {
      throw new AppError(
        'Đề không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'upload_not_found',
      );
    }

    if (upload.preview_pending !== 1) {
      throw new AppError(
        'Tải lại trang để xem trạng thái hiện tại.',
        409,
        'preview_already_processed',
      );
    }

    let preview: PreviewEnvelope;
    try {
      const rawPreview = await this.storage.readPreview(userId, uploadId);
      preview = this.validatePreview(rawPreview);
    } catch {
      throw new AppError(
        'Chạy lại phân tích để tạo preview mới.',
        409,
        'preview_invalid',
      );
    }

    const saved = await this.repository.saveAnalysis(
      uploadId,
      `${preview.provider}:${preview.model}`,
      preview.analysis_version,
      preview.extraction,
    );

    if (!saved) {
      throw new AppError(
        'Tải lại trang để xem trạng thái hiện tại.',
        409,
        'preview_already_processed',
      );
    }

    await this.storage.deletePreview(userId, uploadId);
  }

  async retry(
    userId: string,
    uploadId: string,
    previewRetry = false,
  ): Promise<void> {
    assertId(uploadId, 'Đề không tồn tại.');
    const attemptId = this.identifiers.create();

    const changed = previewRetry
      ? await this.repository.retryPreviewUpload(uploadId, userId, attemptId)
      : await this.repository.retryUpload(uploadId, userId, attemptId);

    if (!changed) {
      const message = previewRetry
        ? 'Preview không còn ở trạng thái chờ xác nhận.'
        : 'Chỉ đề bị lỗi mới có thể phân tích lại.';
      throw new AppError(message, 409, 'retry_not_available');
    }

    await this.storage.deletePreview(userId, uploadId);
    await this.queue.enqueue(uploadId, attemptId);
  }

  validatePreview(value: unknown): PreviewEnvelope {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('invalid_preview');
    }

    const preview = value as Record<string, unknown>;
    const extraction: Extraction = validateExtraction(preview.extraction);
    const provider = typeof preview.provider === 'string' ? preview.provider.trim() : '';

    if (
      !/^[a-z][a-z0-9._-]{0,63}$/i.test(provider) ||
      typeof preview.model !== 'string' ||
      !preview.model.trim() ||
      preview.analysis_version !== ANALYSIS_VERSION
    ) {
      throw new Error('invalid_preview_metadata');
    }

    return {
      provider,
      model: preview.model,
      analysis_version: ANALYSIS_VERSION,
      extraction,
    };
  }
}
