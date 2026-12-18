import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../../../api/client';
import { ErrorAlert, SKILL_NAMES } from '../../../components/layout';
import type { ComposedExam, ExamPart } from '../../../types/practice.types';

export function partLabel(part: ExamPart) {
  return [part.title || `Phần ${part.position + 1}`, part.upload_title,
    SKILL_NAMES[part.skill], `${part.item_count} câu`].filter(Boolean).join(' · ');
}

export function ExamBuilder({ parts, saving, setSaving, onCreated }: {
  parts: ExamPart[];
  saving: boolean;
  setSaving: (value: boolean) => void;
  onCreated: (exam: ComposedExam) => void;
}) {
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState<ExamPart[]>([]);
  const [error, setError] = useState('');
  const count = chosen.reduce((sum, part) => sum + part.item_count, 0);
  const remaining = parts.filter(part => !chosen.includes(part));

  function move(index: number, offset: number) {
    const ordered = [...chosen];
    const next = index + offset;
    [ordered[index], ordered[next]] = [ordered[next], ordered[index]];
    setChosen(ordered);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const { id } = await api<{ id: string }>('/api/exams', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), stimulus_ids: chosen.map(part => part.id) }),
      });
      onCreated({ id, title: title.trim(), parts: chosen, ready: true });
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <fieldset className="stack-form exam-builder" disabled={saving}>
        <legend>Ghép đề mới</legend>
        <label>
          Tên đề ghép
          <input type="text" required maxLength={120} value={title}
            onChange={event => setTitle(event.currentTarget.value)} />
        </label>
        <label>
          Thêm phần đã duyệt
          <select value="" disabled={!remaining.length || chosen.length >= 300}
            onChange={event => setChosen([...chosen, remaining[Number(event.currentTarget.value)]])}>
            <option value="" disabled>{remaining.length ? 'Chọn phần để thêm' : 'Đã thêm tất cả các phần'}</option>
            {remaining.map((part, i) => <option key={part.id} value={i}>{partLabel(part)}</option>)}
          </select>
        </label>
        {chosen.length > 0 && (
          <ol className="exam-parts">
            {chosen.map((part, i) => (
              <li key={part.id}>
                {partLabel(part)}
                <div className="part-controls">
                  <button type="button" className="button button-secondary" disabled={!i}
                    aria-label={`Chuyển phần ${i + 1} lên`} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="button button-secondary" disabled={i === chosen.length - 1}
                    aria-label={`Chuyển phần ${i + 1} xuống`} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="text-button" aria-label={`Bỏ phần ${i + 1}`}
                    onClick={() => setChosen(chosen.filter(item => item !== part))}>Bỏ</button>
                </div>
              </li>
            ))}
          </ol>
        )}
        <span role="status">{chosen.length}/300 phần · {count}/2000 câu</span>
        {count > 2000 && <ErrorAlert>Bỏ bớt phần để đề có tối đa 2000 câu.</ErrorAlert>}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <button className="button button-primary" disabled={!title.trim() || !chosen.length || count > 2000}>
          {saving ? 'Đang lưu…' : 'Lưu đề ghép'}
        </button>
      </fieldset>
    </form>
  );
}
