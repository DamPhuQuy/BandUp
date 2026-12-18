import { useEffect, useState } from 'react';
import { api, messageOf } from '../../api/client';
import { ErrorAlert, ITEM_TYPES, SKILL_NAMES } from '../../components/layout';
import type { HistoryRow } from '../../types/practice.types';

export function HistoryPage() {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api<{ rows: HistoryRow[] }>('/api/history')
      .then((result) => setRows(result.rows))
      .catch((reason) => setError(messageOf(reason)))
      .finally(() => setLoaded(true));
  }, []);

  return (
    <>
      <section className="section-heading">
        <div>
          <div className="eyebrow">TIẾN ĐỘ CỦA BẠN</div>
          <h1>Lịch sử luyện tập</h1>
          <p>Câu trả lời được lưu theo từng đề và phiên luyện.</p>
        </div>
      </section>

      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      <section className="panel history-panel">
        {rows.length ? (
          rows.map((row) => (
            <div className="history-row" key={row.id}>
              <div>
                <strong>{row.exam_title}</strong>
                <small>
                  {row.task_type === 'all' ? 'Tất cả dạng câu hỏi' :
                    `${SKILL_NAMES[row.skill] ?? 'Skill'} · ${ITEM_TYPES[row.task_type] ?? 'Dạng bài'}`} ·{' '}
                  {row.created_at.slice(0, 16)}
                </small>
              </div>
              <span className="history-score">
                {Number(row.scored)
                  ? `${Number(row.correct ?? 0)} / ${Number(row.scored)}`
                  : '—'}
                <small>
                  {Number(row.answered ?? 0)} câu đã lưu · {Number(row.scored ?? 0)} câu tự chấm
                </small>
              </span>
            </div>
          ))
        ) : (
          <div className="empty-state">
            <strong>{loaded ? 'Chưa có phiên luyện' : 'Đang tải lịch sử…'}</strong>
            <p>Các phiên đã hoàn thành sẽ xuất hiện ở đây.</p>
          </div>
        )}
      </section>
    </>
  );
}
