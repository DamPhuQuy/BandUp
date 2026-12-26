import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { api, messageOf } from '../../api/client';
import { ConfirmButton, ErrorAlert, ITEM_TYPES, SKILL_NAMES } from '../../components/layout';
import { ExamBuilder, partLabel } from './components/exam-builder';
import type { ComposedExam, ExamPart, ReadyFilter, ReadyUpload } from '../../types/practice.types';
import { countLabel } from '../../utils/formatters';

export function PracticeSetupPage() {
  const [, navigate] = useLocation();
  const [uploads, setUploads] = useState<ReadyUpload[]>([]);
  const [filters, setFilters] = useState<ReadyFilter[]>([]);
  const [uploadId, setUploadId] = useState('');
  const [skill, setSkill] = useState('');
  const [taskType, setTaskType] = useState('');
  const [scope, setScope] = useState('type');
  const [parts, setParts] = useState<ExamPart[]>([]);
  const [partId, setPartId] = useState('');
  const [exams, setExams] = useState<ComposedExam[]>([]);
  const [examId, setExamId] = useState('');
  const [busy, setBusy] = useState(false);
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
    Promise.all([
      api<{ uploads: ReadyUpload[]; filters: ReadyFilter[] }>('/api/practice/options'),
      api<{ parts: ExamPart[]; exams: ComposedExam[] }>('/api/exams').catch(reason => {
        setError(messageOf(reason));
        return { parts: [], exams: [] };
      }),
    ])
      .then(([result, library]) => {
        setParts(library.parts);
        setPartId(library.parts[0]?.id ?? '');
        setExams(library.exams);
        setExamId(library.exams[0]?.id ?? '');
        if (!result.uploads.length) setScope(library.parts.length ? 'part' : 'exam');
        else if (!result.filters.length) setScope('all');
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

  const exam = exams.find(item => item.id === examId);
  const creating = scope === 'exam' && !exam;
  const canStart = scope === 'exam' ? exam?.ready : scope === 'part' ? partId :
    uploadId && (scope === 'all' || (skill && taskType));

  async function removeExam(id: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/exams/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const remaining = exams.filter(item => item.id !== id);
      setExams(remaining);
      setExamId(remaining[0]?.id ?? '');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canStart) return;
    setError('');
    setBusy(true);
    const body = scope === 'exam' ? { exam_id: examId }
      : scope === 'part' ? { stimulus_id: partId }
      : scope === 'all' ? { upload_id: uploadId, scope }
      : { upload_id: uploadId, skill, task_type: taskType };
    try {
      const result = await api<{ sessionId: string }>('/api/practice/start', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      navigate(`/practice/session/${result.sessionId}`);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  }

  if (!loaded) {
    return (
      <section className="panel practice-setup" role="status">
        <h1>Choose what to practice</h1>
        <p>Loading approved questions…</p>
      </section>
    );
  }

  if (!uploads.length && !exams.length && !parts.length) {
    return (
      <section className="panel empty-panel">
        {error ? <ErrorAlert>{error}</ErrorAlert> : <>
          <h1>No documents ready for practice</h1>
          <p>Upload a document and approve its questions to start practicing.</p>
        </>}
        <Link className="button button-primary" href="/">
          Go to Library <span>→</span>
        </Link>
      </section>
    );
  }

  return (
    <section className="panel practice-setup">
      <h1>Choose what to practice</h1>
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      <div className="stack-form">
        <label>
          Practice mode
          <select disabled={busy} value={scope} onChange={event => {
            setScope(event.currentTarget.value);
            setError('');
          }}>
            <option value="type" disabled={!filters.length}>By question type</option>
            <option value="all" disabled={!uploads.length}>Entire document</option>
            <option value="part" disabled={!parts.length}>Single part</option>
            <option value="exam" disabled={!parts.length && !exams.length}>Custom exam</option>
          </select>
        </label>
        {scope === 'exam' && (
          <label>
            Custom exam
            <select disabled={busy} value={examId} onChange={event => setExamId(event.currentTarget.value)}>
              {exams.map(item => (
                <option key={item.id} value={item.id}>
                  {item.title}{item.ready ? '' : ' · Not ready'}
                </option>
              ))}
              {parts.length > 0 && <option value="">+ Create custom exam</option>}
            </select>
          </label>
        )}
      </div>
      {creating ? (
        <ExamBuilder parts={parts} saving={busy} setSaving={setBusy} onCreated={item => {
          setExams([item, ...exams]);
          setExamId(item.id);
          setError('');
        }} />
      ) : (
        <form className="stack-form" onSubmit={start}>
          {scope === 'exam' && exam && (
            <>
              {!exam.ready && <ErrorAlert>Some parts were deleted or have no approved questions.</ErrorAlert>}
              <ol className="exam-parts">
                {exam.parts.map(part => <li key={part.id}>{partLabel(part)}</li>)}
              </ol>
              <ConfirmButton className="button button-danger" disabled={busy}
                message={`Delete the custom exam “${exam.title}”? Your original documents and practice sessions will be kept.`}
                onConfirm={() => removeExam(exam.id)}>
                Delete custom exam
              </ConfirmButton>
            </>
          )}
          {scope === 'part' && (
            <label>
              Approved part
              <select disabled={busy} value={partId} onChange={event => setPartId(event.currentTarget.value)} required>
                {parts.map(part => <option key={part.id} value={part.id}>{partLabel(part)}</option>)}
              </select>
            </label>
          )}
          {(scope === 'type' || scope === 'all') && (
            <label>
              Document
              <select
                disabled={busy} value={uploadId}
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
                    {item.display_title} · {countLabel(item.item_count, 'question')}
                  </option>
                ))}
              </select>
            </label>
          )}

          {scope === 'type' && (
            <div className="field-grid field-grid-small">
              <label>
                Skill
                <select
                  disabled={busy} value={skill}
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
                Question type
                <select
                  disabled={busy} value={taskType}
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
          )}

          <button
            className="button button-primary"
            type="submit"
            disabled={busy || !canStart}
          >
            {busy ? 'Working…' : 'Start practice session →'}
          </button>
        </form>
      )}
      <p className="fine-print">
        Practice sessions include only questions you’ve approved. You won’t receive an IELTS band score.
      </p>
    </section>
  );
}
