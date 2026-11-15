import { AppError } from '#shared/errors.js';
import type { UploadRecord } from '#shared/domain/types.js';

export const ANALYSIS_VERSION = 'llm-exam-schema-v1';

export const UUID_PATTERN = /^[0-9a-fA-F-]{36}$/;

export const ALLOWED_SKILLS = [
  'unknown',
  'reading',
  'listening',
  'writing',
  'speaking',
];

export const ALLOWED_TASK_TYPES = [
  'unknown',
  'multiple_choice_single',
  'multiple_choice_multi',
  'true_false_not_given',
  'yes_no_not_given',
  'short_answer',
  'sentence_completion',
  'matching',
];

export function assertId(value: string, message: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new AppError(message, 404, 'invalid_id');
  }
}

export function issueMessage(issue: string): string {
  const messages: Record<string, string> = {
    missing_metadata: 'Chọn skill và dạng câu hỏi trước khi duyệt.',
    invalid_metadata: 'Chọn skill và dạng câu hỏi trong danh sách.',
    invalid_options: 'Câu multiple choice cần ít nhất hai lựa chọn với ký tự không trùng nhau.',
    invalid_answer_key: 'Đáp án phải dùng ký tự của các lựa chọn đã nhập.',
    empty_prompt: 'Nhập nội dung câu hỏi trước khi duyệt.',
  };

  return messages[issue] ?? 'Rà soát lại câu hỏi trước khi duyệt.';
}

export function publicUpload(upload: UploadRecord) {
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
