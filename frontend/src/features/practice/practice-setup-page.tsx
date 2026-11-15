import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { api, messageOf } from '../../api/client';
import { ErrorAlert, ITEM_TYPES, SKILL_NAMES } from '../../components/layout';
import type { ReadyFilter, ReadyUpload } from '../../types/practice.types';

export function PracticeSetupPage() {
  const [, navigate] = useLocation();
  const [uploads, setUploads] = useState<ReadyUpload[]>([]);
  const [filters, setFilters] = useState<ReadyFilter[]>([]);
  const [uploadId, setUploadId] = useState('');
  const [skill, setSkill] = useState('');
  const [taskType, setTaskType] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  const available = useMemo(
    () => filters.filter((filter) => filter.upload_id === uploadId),
    [filters, uploadId],
  );
  const skills = useMemo(
    () => [...new Set(available.map((filter) => filter.skill))],
    [available],
  );
  const types = useMemo(
    () => [
      ...new Set(
        available
          .filter((filter) => filter.skill === skill)
          .map((filter) => filter.task_type),
      ),
    ],
    [available, skill],
  );

  useEffect(() => {
    api<{ uploads: ReadyUpload[]; filters: ReadyFilter[] }>('/api/practice/options')
      .then((result) => {
        setUploads(result.uploads);
        setFilters(result.filters);
        const initialUpload = result.uploads[0]?.id ?? '';
        const firstFilter = result.filters.find(
          (filter) => filter.upload_id === initialUpload,
        );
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
        method: 'POST',
        body: JSON.stringify({ upload_id: uploadId, skill, task_type: taskType }),
      });
      navigate(`/practice/session/${result.sessionId}`);
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  if (!uploads.length) {
    return (
      <section className="panel empty-panel">
        <h1>{loaded ? 'Chưa có đề sẵn sàng' : 'Đang tải đề đã duyệt…'}</h1>
        <p>Tải đề lên và duyệt câu hỏi trước khi bắt đầu luyện.</p>
        <Link className="button button-primary" href="/">
          Đến thư viện <span>→</span>
        </Link>
        {error ? <ErrorAlert>{error}</ErrorAlert> : null}
      </section>
    );
  }

  return (
    <section className="panel practice-setup">
      <div className="eyebrow">PHIÊN NGẮN</div>
      <h1>Chọn mục tiêu luyện tập</h1>
      <p>Chọn một đề đã duyệt, sau đó lọc câu hỏi theo skill và dạng bài.</p>
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      <form className="stack-form" onSubmit={(event) => void start(event)}>
        <label>
          Đề
          <select
            value={uploadId}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const next = filters.find((filter) => filter.upload_id === value);
              setUploadId(value);
              setSkill(next?.skill ?? '');
              setTaskType(next?.task_type ?? '');
            }}
            required
          >
            {uploads.map((item) => (
              <option key={item.id} value={item.id}>
                {item.display_title} · {item.item_count} câu
              </option>
            ))}
          </select>
        </label>

        <div className="field-grid field-grid-small">
          <label>
            Skill
            <select
              value={skill}
              onChange={(event) => {
                const value = event.currentTarget.value;
                const next = filters.find(
                  (filter) => filter.upload_id === uploadId && filter.skill === value,
                );
                setSkill(value);
                setTaskType(next?.task_type ?? '');
              }}
              required
            >
              {skills.map((value) => (
                <option value={value} key={value}>
                  {SKILL_NAMES[value] ?? value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Dạng câu hỏi
            <select
              value={taskType}
              onChange={(event) => setTaskType(event.currentTarget.value)}
              required
            >
              {types.map((value) => (
                <option value={value} key={value}>
                  {ITEM_TYPES[value] ?? value}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          className="button button-primary"
          type="submit"
          disabled={!loaded || !skill || !taskType}
        >
          Bắt đầu phiên <span>→</span>
        </button>
      </form>
      <p className="fine-print">
        Chỉ câu hỏi bạn đã duyệt mới được đưa vào phiên. Kết quả phiên không phải điểm IELTS.
      </p>
    </section>
  );
}
