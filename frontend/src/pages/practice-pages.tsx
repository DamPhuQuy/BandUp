import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { api, messageOf } from '../api/client';
import { ErrorAlert, ITEM_TYPES, SKILL_NAMES } from '../components/layout';

interface ReadyUpload { id: string; display_title: string; item_count: number }
interface ReadyFilter { upload_id: string; skill: string; task_type: string }
interface PracticeItem {
  id: string; number: string; prompt: string; options_json: string; answer_text: string | null;
  task_type: string; stimulus_title?: string; stimulus_content?: string;
}
interface Attempt { id: string; item_id: string; submitted_answer: string; is_correct: number | null; created_at: string }
interface PracticeData {
  session: { id: string; exam_title: string; skill: string; task_type: string; current_index: number; status: string };
  items: PracticeItem[];
  attempts: Attempt[];
}
interface Choice { key: string; text: string }

function decodeOptions(value: string): Choice[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is Choice => Boolean(item && typeof item === 'object' && typeof item.key === 'string' && typeof item.text === 'string')) : [];
  } catch { return []; }
}

export function PracticePage() {
  const [, navigate] = useLocation();
  const [uploads, setUploads] = useState<ReadyUpload[]>([]);
  const [filters, setFilters] = useState<ReadyFilter[]>([]);
  const [uploadId, setUploadId] = useState('');
  const [skill, setSkill] = useState('');
  const [taskType, setTaskType] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const available = useMemo(() => filters.filter((filter) => filter.upload_id === uploadId), [filters, uploadId]);
  const skills = useMemo(() => [...new Set(available.map((filter) => filter.skill))], [available]);
  const types = useMemo(() => [...new Set(available.filter((filter) => filter.skill === skill).map((filter) => filter.task_type))], [available, skill]);

  useEffect(() => {
    api<{ uploads: ReadyUpload[]; filters: ReadyFilter[] }>('/api/practice/options')
      .then((result) => {
        setUploads(result.uploads);
        setFilters(result.filters);
        const initialUpload = result.uploads[0]?.id ?? '';
        const firstFilter = result.filters.find((filter) => filter.upload_id === initialUpload);
        setUploadId(initialUpload);
        setSkill(firstFilter?.skill ?? '');
        setTaskType(firstFilter?.task_type ?? '');
      })
      .catch((reason) => setError(messageOf(reason)))
      .finally(() => setLoaded(true));
  }, []);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      const result = await api<{ sessionId: string }>('/api/practice/start', {
        method: 'POST', body: JSON.stringify({ upload_id: uploadId, skill, task_type: taskType }),
      });
      navigate(`/practice/session/${result.sessionId}`);
    } catch (reason) { setError(messageOf(reason)); }
  }

  return uploads.length ? <section className="panel practice-setup"><div className="eyebrow">PHIÊN NGẮN</div><h1>Chọn mục tiêu luyện tập</h1><p>Chọn một đề đã duyệt, sau đó lọc câu hỏi theo skill và dạng bài.</p>
    {error ? <ErrorAlert>{error}</ErrorAlert> : null}
    <form className="stack-form" onSubmit={(event) => void start(event)}>
      <label>Đề<select value={uploadId} onChange={(event) => {
        const value = event.currentTarget.value;
        const next = filters.find((filter) => filter.upload_id === value);
        setUploadId(value); setSkill(next?.skill ?? ''); setTaskType(next?.task_type ?? '');
      }} required>{uploads.map((item) => <option key={item.id} value={item.id}>{item.display_title} · {item.item_count} câu</option>)}</select></label>
      <div className="field-grid field-grid-small">
        <label>Skill<select value={skill} onChange={(event) => {
          const value = event.currentTarget.value;
          const next = filters.find((filter) => filter.upload_id === uploadId && filter.skill === value);
          setSkill(value); setTaskType(next?.task_type ?? '');
        }} required>{skills.map((value) => <option value={value} key={value}>{SKILL_NAMES[value] ?? value}</option>)}</select></label>
        <label>Dạng câu hỏi<select value={taskType} onChange={(event) => setTaskType(event.currentTarget.value)} required>{types.map((value) => <option value={value} key={value}>{ITEM_TYPES[value] ?? value}</option>)}</select></label>
      </div>
      <button className="button button-primary" type="submit" disabled={!loaded || !skill || !taskType}>Bắt đầu phiên <span>→</span></button>
    </form><p className="fine-print">Chỉ câu hỏi bạn đã duyệt mới được đưa vào phiên. Kết quả phiên không phải điểm IELTS.</p>
  </section> : <section className="panel empty-panel"><div className="empty-icon">◈</div><h1>{loaded ? 'Chưa có đề sẵn sàng' : 'Đang tải đề đã duyệt…'}</h1><p>Tải đề lên và duyệt câu hỏi trước khi bắt đầu luyện.</p><Link className="button button-primary" href="/">Đến thư viện <span>→</span></Link>{error ? <ErrorAlert>{error}</ErrorAlert> : null}</section>;
}

export function PracticeSessionPage({ id }: { id: string }) {
  const [data, setData] = useState<PracticeData | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState('');
  const [answers, setAnswers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<PracticeData>(`/api/practice/session/${encodeURIComponent(id)}`)
      .then(setData).catch((reason) => setError(messageOf(reason)));
  }, [id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    const index = data.session.current_index;
    const item = data.items[index];
    if (!item) return;
    const finalAnswer = answers.length ? answers.join(',') : answer;
    setError('');
    setBusy(true);
    try {
      const result = await api<{ data: PracticeData; notice: string }>(`/api/practice/session/${id}/answer`, {
        method: 'POST', body: JSON.stringify({ item_id: item.id, answer: finalAnswer }),
      });
      setData(result.data);
      setNotice(result.notice);
      setAnswer(''); setAnswers([]);
    } catch (reason) { setError(messageOf(reason)); }
    finally { setBusy(false); }
  }

  if (!data) return <section className="panel empty-panel"><h1>{error ? 'Không mở được phiên luyện' : 'Đang mở phiên luyện…'}</h1>{error ? <><p>{error}</p><Link className="button button-secondary" href="/practice">Quay lại</Link></> : null}</section>;
  const { session, items, attempts } = data;
  const currentIndex = session.current_index;
  if (session.status === 'complete' || currentIndex >= items.length) {
    const scored = attempts.filter((attempt) => attempt.is_correct !== null);
    const correct = scored.filter((attempt) => attempt.is_correct === 1).length;
    const unscored = attempts.length - scored.length;
    const scoreText = scored.length
      ? `${correct}/${scored.length} câu có đáp án${unscored ? ` · ${unscored} câu được lưu nhưng không tự chấm` : ''}`
      : `Đã lưu ${attempts.length} câu trả lời · đề không có đáp án để tự chấm`;
    return <section className="completion-card"><div className="completion-mark">✓</div><div className="eyebrow">PHIÊN ĐÃ LƯU</div><h1>Hoàn thành phiên luyện</h1><p>{scoreText}</p><div className="completion-actions"><Link className="button button-primary" href="/practice">Luyện tiếp</Link><Link className="button button-secondary" href="/history">Xem lịch sử</Link></div></section>;
  }
  const item = items[currentIndex]!;
  const options = decodeOptions(item.options_json);
  const multi = item.task_type === 'multiple_choice_multi';
  const contextContent = item.stimulus_content?.trim();
  const progress = Math.min(100, Math.floor((currentIndex / Math.max(items.length, 1)) * 20) * 5);
  return <>
    <div className="breadcrumbs"><Link href="/practice">Luyện tập</Link><span>/</span><span>{session.exam_title}</span></div>
    <section className="practice-progress"><div><div className="eyebrow">{SKILL_NAMES[session.skill] ?? 'Skill'} · {ITEM_TYPES[session.task_type] ?? 'Dạng bài'}</div><h1>{session.exam_title}</h1></div><span className="progress-count">{currentIndex + 1} / {items.length}</span></section>
    <div className="progress-track"><span className={`progress-${progress}`} /></div>
    {notice ? <ErrorAlert kind="success">{notice}</ErrorAlert> : null}{error ? <ErrorAlert>{error}</ErrorAlert> : null}
    {contextContent ? <details className="practice-context"><summary>{item.stimulus_title || 'Ngữ cảnh'}</summary><pre>{contextContent}</pre></details> : null}
    <article className="practice-question"><div className="question-number">CÂU {item.number}</div><h2>{item.prompt}</h2>
      <form onSubmit={(event) => void submit(event)}>
        {options.length ? <div className="answer-options">{options.map((option) => <label className="answer-option" key={option.key}>
          <input type={multi ? 'checkbox' : 'radio'} name={multi ? 'answers' : 'answer'} value={option.key}
            checked={multi ? answers.includes(option.key) : answer === option.key}
            onChange={(event) => {
              const isChecked = event.currentTarget.checked;
              if (multi) setAnswers((current) => isChecked ? [...current, option.key] : current.filter((value) => value !== option.key));
              else setAnswer(option.key);
            }} required={!multi} />
          <span className="option-key">{option.key}</span><span>{option.text}</span>
        </label>)}</div> : <label className="answer-text">Your answer<input type="text" name="answer" maxLength={500} required autoComplete="off" value={answer} onChange={(event) => setAnswer(event.currentTarget.value)} /></label>}
        <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Gửi câu trả lời'} <span>→</span></button>
      </form>
      <p className="fine-print">Phiên luyện không tạo điểm band. Câu không có đáp án trong file sẽ được lưu nhưng không tự chấm.</p>
    </article>
  </>;
}
