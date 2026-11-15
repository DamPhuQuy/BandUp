import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../../../api/client';
import { ErrorAlert, ITEM_TYPES, SKILL_NAMES } from '../../../components/layout';
import type { Choice, SourceRef } from '../../../types/common.types';
import type { ItemRecord } from '../../../types/exam.types';
import { locationNote, parsedJson } from '../../../utils/formatters';

export function QuestionReviewCard({
  item,
  index,
  onSaved,
}: {
  item: ItemRecord;
  index: number;
  onSaved: (notice: string) => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const source = parsedJson<SourceRef & { question?: SourceRef; answer?: SourceRef }>(
    item.source_ref_json,
    {},
  );
  const questionSource = source.question ?? source;
  const answerSource = source.answer;
  const options = parsedJson<Choice[]>(item.options_json, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const action = submitter?.value === 'approve' ? 'approve' : 'draft';
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ notice: string }>(`/api/items/${item.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          number: form.get('number'),
          prompt: form.get('prompt'),
          options: form.get('options'),
          answer: form.get('answer'),
          skill: form.get('skill'),
          task_type: form.get('task_type'),
          action,
        }),
      });
      await onSaved(result.notice);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="question-card" id={`item-${item.id}`}>
      <div className="question-card-head">
        <div>
          <span className="question-number">CÂU {item.number || index + 1}</span>
          {locationNote(questionSource)}
          {answerSource?.page || answerSource?.line ? (
            <small>{locationNote(answerSource, 'Đáp án')}</small>
          ) : null}
        </div>
        {item.review_status === 'approved' ? (
          <span className="status status-complete">Đã duyệt</span>
        ) : (
          <span className="status status-needs_review">Cần rà soát</span>
        )}
      </div>

      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      <form className="review-form" onSubmit={(event) => void save(event)}>
        <div className="field-grid">
          <input type="hidden" name="number" value={item.number} />
          <label>
            Nội dung câu hỏi
            <textarea
              name="prompt"
              rows={3}
              maxLength={4000}
              defaultValue={item.prompt}
              required
            />
          </label>
          <label>
            Lựa chọn <span className="optional">mỗi lựa chọn một dòng: A. ...</span>
            <textarea
              name="options"
              rows={4}
              placeholder={'A. ...\nB. ...'}
              defaultValue={options
                .map((option) => `${option.key}. ${option.text}`)
                .join('\n')}
            />
          </label>
        </div>

        <div className="field-grid field-grid-small">
          <label>
            Đáp án có trong đề
            <input
              name="answer"
              defaultValue={item.answer_text ?? ''}
              maxLength={200}
              placeholder="Để trống nếu nguồn không có đáp án"
            />
          </label>
          <label>
            Skill
            <select name="skill" defaultValue={item.skill}>
              {Object.entries(SKILL_NAMES).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Dạng câu hỏi
            <select name="task_type" defaultValue={item.task_type}>
              {Object.entries(ITEM_TYPES).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="form-actions">
          <button
            className="button button-secondary"
            type="submit"
            name="action"
            value="draft"
            disabled={busy}
          >
            Lưu chỉnh sửa
          </button>
          <button
            className="button button-primary"
            type="submit"
            name="action"
            value="approve"
            disabled={busy}
          >
            Duyệt để luyện
          </button>
        </div>
      </form>
    </article>
  );
}
