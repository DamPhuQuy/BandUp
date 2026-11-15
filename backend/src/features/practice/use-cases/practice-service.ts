import { AppError } from '#shared/errors.js';
import type { PracticeRepository } from '#features/practice/ports/practice-ports.js';
import type { ItemRecord, PracticeData, User } from '#shared/domain/types.js';

const UUID_PATTERN = /^[0-9a-fA-F-]{36}$/;
const SKILLS = new Set(['unknown', 'reading', 'listening', 'writing', 'speaking']);
const TASK_TYPES = new Set([
  'unknown',
  'multiple_choice_single',
  'multiple_choice_multi',
  'true_false_not_given',
  'yes_no_not_given',
  'short_answer',
  'sentence_completion',
  'matching',
]);

export class PracticeService {
  constructor(private readonly repository: PracticeRepository) {}

  async options(userId: string) {
    const [uploads, filters] = await Promise.all([
      this.repository.listReadyUploads(userId),
      this.repository.listReadyFilters(userId),
    ]);
    return { uploads, filters };
  }

  async start(
    user: User,
    input: { uploadId: string; skill: string; taskType: string },
  ) {
    if (
      !UUID_PATTERN.test(input.uploadId) || !SKILLS.has(input.skill) ||
      !TASK_TYPES.has(input.taskType)
    ) {
      throw new AppError('Chọn lại đề, skill và dạng câu hỏi.', 400, 'invalid_practice_filter');
    }
    const created = await this.repository.createPracticeSession(
      user.id,
      input.uploadId,
      input.skill,
      input.taskType,
    );
    if (!created) {
      throw new AppError('Không có câu đã duyệt khớp lựa chọn này.', 409, 'no_matching_questions');
    }
    return created;
  }

  async get(userId: string, sessionId: string) {
    if (!UUID_PATTERN.test(sessionId)) {
      throw new AppError('Phiên luyện không tồn tại.', 404, 'session_not_found');
    }
    const data = await this.repository.getPracticeSession(sessionId, userId);
    if (!data) {
      throw new AppError(
        'Phiên luyện không tồn tại hoặc không thuộc tài khoản của bạn.',
        404,
        'session_not_found',
      );
    }
    return safePracticeData(data);
  }

  async submit(
    userId: string,
    sessionId: string,
    itemId: string,
    answer: string,
  ) {
    if (!UUID_PATTERN.test(sessionId) || !UUID_PATTERN.test(itemId)) {
      throw new AppError('Tải lại phiên luyện rồi thử lại.', 400, 'invalid_answer_request');
    }
    if (!answer.trim()) {
      throw new AppError('Chọn hoặc nhập câu trả lời trước khi gửi.', 400, 'empty_answer');
    }
    const outcome = await this.repository.submitAttempt(
      sessionId,
      userId,
      itemId,
      answer.slice(0, 500),
    );
    if (!outcome) {
      throw new AppError(
        'Phiên luyện không tồn tại hoặc đã hoàn thành.',
        409,
        'session_not_available',
      );
    }
    const data = await this.repository.getPracticeSession(sessionId, userId);
    if (!data) throw new AppError('Phiên luyện không còn khả dụng.', 404, 'session_not_found');
    let notice: string;
    if (outcome.correct === null) {
      notice = 'Đã lưu câu trả lời. File không có đáp án để tự chấm câu này.';
    } else if (outcome.correct) notice = 'Chính xác. Câu trả lời đã được lưu.';
    else if (outcome.answer_text) {
      notice = `Chưa đúng. Đáp án trong tài liệu: ${outcome.answer_text}.`;
    } else notice = 'Câu trả lời đã được lưu.';
    return { data: safePracticeData(data), notice };
  }

  async history(userId: string): Promise<Array<Record<string, unknown>>> {
    const rows = await this.repository.listHistory(userId);
    return rows.map((row) => ({
      id: row.id,
      exam_title: row.exam_title,
      skill: row.skill,
      task_type: row.task_type,
      status: row.status,
      created_at: row.created_at,
      answered: row.answered,
      correct: row.correct,
      scored: row.scored,
    }));
  }
}

type SafePracticeData = Omit<PracticeData, 'items'> & {
  items: Array<Omit<ItemRecord, 'answer_text'>>;
};

function safePracticeData(data: PracticeData): SafePracticeData {
  return {
    ...data,
    items: data.items.map(({ answer_text: _answerText, ...item }) => item),
  };
}
