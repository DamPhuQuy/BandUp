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
          <div className="eyebrow">YOUR PROGRESS</div>
          <h1>Practice history</h1>
          <p>Your answers are saved for each practice session.</p>
        </div>
      </section>

      <section className="panel history-panel">
        {error ? <ErrorAlert>{error}</ErrorAlert> : rows.length ? (
          rows.map((row) => (
            <div className="history-row" key={row.id}>
              <div>
                <strong>{row.exam_title}</strong>
                <small>
                  {row.task_type === 'all' ? 'All question types' :
                    `${SKILL_NAMES[row.skill] ?? 'Unspecified'} · ${ITEM_TYPES[row.task_type] ?? 'Unclassified'}`} ·{' '}
                  {row.created_at.slice(0, 16)}
                </small>
              </div>
              <span className="history-score">
                {Number(row.scored)
                  ? `${Number(row.correct ?? 0)} / ${Number(row.scored)}`
                  : '—'}
                <small>
                  {Number(row.answered ?? 0)} saved · {Number(row.scored ?? 0)} automatically scored
                </small>
              </span>
            </div>
          ))
        ) : (
          <div className="empty-state" role="status">
            <strong>{loaded ? 'No practice sessions yet' : 'Loading history…'}</strong>
            {loaded && <p>Completed sessions will appear here.</p>}
          </div>
        )}
      </section>
    </>
  );
}
