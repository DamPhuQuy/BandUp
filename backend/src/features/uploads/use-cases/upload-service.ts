import { AppError } from '../../../shared/errors.js';
import type {
  Extraction,
  PreviewEnvelope,
  ReviewInput,
  UploadRecord,
  User,
} from '../../../shared/domain/types.js';
import { validateExtraction } from '../../../shared/domain/extraction.js';
import { approvalIssue, parseOptionLines } from '../../../shared/domain/review.js';
import type { Settings } from '../../../shared/settings.js';
import type {
  AnalysisQueuePort,
  DocumentAnalyzer,
  StoragePort,
  UploadIdentityPort,
  UploadRepository,
  UploadValidator,
} from '../ports/upload-ports.js';

export const ANALYSIS_VERSION = 'llm-exam-schema-v1';

const UUID_PATTERN = /^[0-9a-fA-F-]{36}$/;
const ALLOWED_SKILLS = [
  'unknown',
  'reading',
  'listening',
  'writing',
  'speaking',
];
const ALLOWED_TASK_TYPES = [
  'unknown',
  'multiple_choice_single',
  'multiple_choice_multi',
  'true_false_not_given',
  'yes_no_not_given',
  'short_answer',
  'sentence_completion',
  'matching',
];

export class UploadService {
  constructor(
    private readonly repository: UploadRepository,
    private readonly storage: StoragePort,
    private readonly queue: AnalysisQueuePort,
    private readonly analyzer: DocumentAnalyzer,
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

  async detail(
    userId: string,
    uploadId: string,
  ): Promise<Record<string, unknown>> {
    this.assertId(uploadId, 'Tài liệu không tồn tại.');

    const upload = await this.repository.getUpload(uploadId, userId);
    if (!upload) {
      throw new AppError(
        'Tài liệu không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'upload_not_found',
      );
    }

    if (upload.preview_pending === 1) {
      return this.previewDetail(userId, uploadId, upload);
    }

    const detail = await this.repository.getExamDetail(uploadId, userId);
    if (!detail) {
      throw new AppError(
        'Tài liệu không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'upload_not_found',
      );
    }

    return {
      ...detail,
      upload: publicUpload(detail.upload),
      mode: 'review',
    };
  }

  async confirmPreview(
    userId: string,
    uploadId: string,
    confirmed: boolean,
  ): Promise<void> {
    this.assertId(uploadId, 'Đề không tồn tại.');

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
    this.assertId(uploadId, 'Đề không tồn tại.');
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

  async delete(userId: string, uploadId: string): Promise<void> {
    this.assertId(uploadId, 'Đề không tồn tại.');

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

  async source(
    userId: string,
    uploadId: string,
  ): Promise<{ payload: Uint8Array; filename: string }> {
    this.assertId(uploadId, 'Tài liệu không tồn tại.');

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

  async addManualItem(userId: string, uploadId: string): Promise<void> {
    this.assertId(uploadId, 'Đề không tồn tại.');

    const added = await this.repository.addManualItem(uploadId, userId);
    if (!added) {
      throw new AppError(
        'Đề không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'upload_not_found',
      );
    }
  }

  async bulkApprove(
    userId: string,
    uploadId: string,
  ): Promise<{ approved: number; skipped: number }> {
    this.assertId(uploadId, 'Đề không tồn tại.');

    const upload = await this.repository.getUpload(uploadId, userId);
    if (!upload) {
      throw new AppError(
        'Đề không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'upload_not_found',
      );
    }

    const result = await this.repository.bulkApproveReviewableItems(
      uploadId,
      userId,
    );

    if (!result) {
      throw new AppError(
        'Preview đang chờ xác nhận hoặc đề không còn khả dụng.',
        409,
        'bulk_approval_unavailable',
      );
    }

    return result;
  }

  async reviewItem(
    userId: string,
    itemId: string,
    body: Record<string, unknown>,
  ): Promise<{ uploadId: string; notice: string }> {
    this.assertId(itemId, 'Câu hỏi không tồn tại.');

    const item = await this.repository.getItemForOwner(itemId, userId);
    if (!item) {
      throw new AppError(
        'Câu hỏi không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'item_not_found',
      );
    }

    const skill = String(body.skill ?? 'unknown');
    const taskType = String(body.task_type ?? 'unknown');
    if (
      !ALLOWED_SKILLS.includes(skill) ||
      !ALLOWED_TASK_TYPES.includes(taskType)
    ) {
      throw new AppError(
        'Chọn skill và dạng câu hỏi trong danh sách.',
        400,
        'invalid_metadata',
      );
    }

    const prompt = String(body.prompt ?? '').trim();
    if (!prompt) {
      throw new AppError('Nhập nội dung câu hỏi trước khi lưu.', 400, 'empty_prompt');
    }

    const options = parseOptionLines(String(body.options ?? ''));
    const answer = String(body.answer ?? '').trim() || null;
    const approve = body.action === 'approve';

    if (approve) {
      const issue = approvalIssue(prompt, options, answer, skill, taskType);
      if (issue) {
        throw new AppError(issueMessage(issue), 400, issue);
      }
    }

    const input: ReviewInput = {
      number: String(body.number ?? item.number ?? '').slice(0, 20),
      prompt,
      options,
      answer_text: answer,
      skill: skill as ReviewInput['skill'],
      task_type: taskType as ReviewInput['task_type'],
      approve,
    };

    const updated = await this.repository.reviewItem(itemId, userId, input);
    if (!updated) {
      throw new AppError('Câu hỏi không còn khả dụng.', 409, 'item_changed');
    }

    return {
      uploadId: String(item.upload_id),
      notice: approve
        ? 'Câu hỏi đã được duyệt và có thể dùng để luyện.'
        : 'Đã lưu chỉnh sửa. Câu hỏi vẫn đang ở trạng thái cần rà soát.',
    };
  }

  private async previewDetail(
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

  private validatePreview(value: unknown): PreviewEnvelope {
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

  private assertId(value: string, message: string): void {
    if (!UUID_PATTERN.test(value)) {
      throw new AppError(message, 404, 'invalid_id');
    }
  }
}

function issueMessage(issue: string): string {
  const messages: Record<string, string> = {
    missing_metadata: 'Chọn skill và dạng câu hỏi trước khi duyệt.',
    invalid_metadata: 'Chọn skill và dạng câu hỏi trong danh sách.',
    invalid_options: 'Câu multiple choice cần ít nhất hai lựa chọn với ký tự không trùng nhau.',
    invalid_answer_key: 'Đáp án phải dùng ký tự của các lựa chọn đã nhập.',
    empty_prompt: 'Nhập nội dung câu hỏi trước khi duyệt.',
  };

  return messages[issue] ?? 'Rà soát lại câu hỏi trước khi duyệt.';
}

function publicUpload(upload: UploadRecord) {
  return {
    id: upload.id,
    original_name: upload.original_name,
    display_title: upload.display_title,
    media_type: upload.media_type,
    size_bytes: upload.size_bytes,
    status: upload.status,
    analysis_method: upload.analysis_method,
    analysis_version: upload.analysis_version,
    preview_pending: upload.preview_pending,
    error_code: upload.error_code,
    created_at: upload.created_at,
    updated_at: upload.updated_at,
    item_count: upload.item_count,
    approved_count: upload.approved_count,
  };
}
