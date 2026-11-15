import { Link } from 'wouter';
import type { Attempt } from '../../../types/practice.types';

export function CompletionCard({ attempts }: { attempts: Attempt[] }) {
  const scored = attempts.filter((attempt) => attempt.is_correct !== null);
  const correct = scored.filter((attempt) => attempt.is_correct === 1).length;
  const unscored = attempts.length - scored.length;
  const scoreText = scored.length
    ? `${correct}/${scored.length} câu có đáp án${
        unscored ? ` · ${unscored} câu được lưu nhưng không tự chấm` : ''
      }`
    : `Đã lưu ${attempts.length} câu trả lời · đề không có đáp án để tự chấm`;

  return (
    <section className="completion-card">
      <div className="eyebrow">PHIÊN ĐÃ LƯU</div>
      <h1>Hoàn thành phiên luyện</h1>
      <p>{scoreText}</p>
      <div className="completion-actions">
        <Link className="button button-primary" href="/practice">
          Luyện tiếp
        </Link>
        <Link className="button button-secondary" href="/history">
          Xem lịch sử
        </Link>
      </div>
    </section>
  );
}
