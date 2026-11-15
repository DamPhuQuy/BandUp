import { AppError } from '#shared/errors.js';
import type { ReviewInput } from '#shared/domain/types.js';
import { approvalIssue, parseOptionLines } from '#shared/domain/review.js';
import type { UploadRepository } from '#features/uploads/ports/upload-ports.js';
import type { ExamPreviewService } from './exam-preview-service.js';
import {
  ALLOWED_SKILLS,
  ALLOWED_TASK_TYPES,
  assertId,
  issueMessage,
  publicUpload,
} from './upload-service-common.js';

export class ExamItemService {
  constructor(
    private readonly repository: UploadRepository,
    private readonly previewService: ExamPreviewService,
  ) {}

  async detail(
    userId: string,
    uploadId: string,
  ): Promise<Record<string, unknown>> {
    assertId(uploadId, 'Tài liệu không tồn tại.');

    const upload = await this.repository.getUpload(uploadId, userId);
    if (!upload) {
      throw new AppError(
        'Tài liệu không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'upload_not_found',
      );
    }

    if (upload.preview_pending === 1) {
      return this.previewService.previewDetail(userId, uploadId, upload);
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

  async addManualItem(userId: string, uploadId: string): Promise<void> {
    assertId(uploadId, 'Đề không tồn tại.');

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
    assertId(uploadId, 'Đề không tồn tại.');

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
    assertId(itemId, 'Câu hỏi không tồn tại.');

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
}
