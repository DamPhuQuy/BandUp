import { AppError } from '#shared/errors.js';
import type { User } from '#shared/domain/types.js';
import type { Settings } from '#shared/settings.js';
import type {
  AnalysisQueuePort,
  StoragePort,
  UploadIdentityPort,
  UploadRepository,
  UploadValidator,
} from '#features/uploads/ports/upload-ports.js';
import { assertId, publicUpload } from './upload-service-common.js';

export class UploadDocumentService {
  constructor(
    private readonly repository: UploadRepository,
    private readonly storage: StoragePort,
    private readonly queue: AnalysisQueuePort,
    private readonly uploadValidator: UploadValidator,
    private readonly identifiers: UploadIdentityPort,
    private readonly settings: Settings,
  ) {}

  async list(userId: string) {
    const uploads = await this.repository.listUploads(userId);
    return uploads.map(publicUpload);
  }

  async create(
    user: User,
    input: {
      filename: string;
      payload: Uint8Array;
      title: string;
      consent: boolean;
    },
  ): Promise<{ id: string }> {
    if (!input.consent) {
      throw new AppError(
        'Xác nhận gửi file đến OpenAI và có thể gửi đến Gemini khi fallback trước khi tải lên.',
        400,
        'provider_consent_required',
      );
    }

    if (!input.payload.byteLength) {
      throw new AppError('File này không có nội dung.', 400, 'empty_upload');
    }

    if (input.payload.byteLength > this.settings.maxUploadBytes) {
      throw new AppError(
        'Dung lượng file vượt giới hạn cho phép.',
        413,
        'upload_too_large',
      );
    }

    let validated;
    try {
      validated = this.uploadValidator.validate(
        input.filename,
        input.payload,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'File chưa được hỗ trợ.';
      throw new AppError(message, 415, 'unsupported_upload');
    }

    const uploadId = this.identifiers.create();
    const analysisAttemptId = this.identifiers.create();
    let storedPath: string | null = null;

    try {
      storedPath = await this.storage.saveUpload(
        user.id,
        uploadId,
        validated.extension,
        input.payload,
      );

      await this.repository.createUpload({
        id: uploadId,
        analysisAttemptId,
        userId: user.id,
        originalName: validated.safeName,
        displayTitle: input.title.trim().slice(0, 120) || validated.safeName,
        storedPath,
        mediaType: validated.mediaType,
        sizeBytes: input.payload.byteLength,
        sha256: await this.identifiers.sha256(input.payload),
      });
    } catch (error) {
      if (storedPath) {
        await this.storage.removeUpload(storedPath).catch(() => undefined);
      }
      throw error;
    }

    await this.queue.enqueue(uploadId, analysisAttemptId);
    return { id: uploadId };
  }

  async source(
    userId: string,
    uploadId: string,
  ): Promise<{ payload: Uint8Array; filename: string }> {
    assertId(uploadId, 'Tài liệu không tồn tại.');

    const upload = await this.repository.getUpload(uploadId, userId);
    if (!upload) {
      throw new AppError(
        'Tài liệu không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'upload_not_found',
      );
    }

    const payload = await this.storage.readUpload(upload.stored_path);
    if (!payload) {
      throw new AppError('File gốc hiện không có sẵn.', 404, 'source_missing');
    }

    return {
      payload,
      filename: upload.original_name,
    };
  }

  async delete(userId: string, uploadId: string): Promise<void> {
    assertId(uploadId, 'Đề không tồn tại.');

    const record = await this.repository.deleteUpload(uploadId, userId);
    if (!record) {
      throw new AppError(
        'Đề không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'upload_not_found',
      );
    }

    await Promise.all([
      this.storage.deletePreview(userId, uploadId),
      this.storage.removeUpload(record.stored_path),
    ]);
  }
}
