import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { api, messageOf } from '../../api/client';
import { ErrorAlert, ITEM_TYPES, SKILL_NAMES } from '../../components/layout';
import type { PracticeData } from '../../types/practice.types';
import { CompletionCard } from './components/completion-card';
import { PracticeQuestionCard } from './components/practice-question-card';

export function PracticeSessionPage({ id }: { id: string }) {
  const [data, setData] = useState<PracticeData | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState('');
  const [answers, setAnswers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api<PracticeData>(`/api/practice/session/${encodeURIComponent(id)}`, { signal })
      .then(result => { if (!signal.aborted) setData(result); })
      .catch(reason => { if (!signal.aborted) setError(messageOf(reason)); });
    return () => controller.abort();
  }, [id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || busy) return;
    const index = data.session.current_index;
    const item = data.items[index];
    if (!item) return;

    const finalAnswer = answers.length ? answers.join(',') : answer;
    setError('');
    setBusy(true);

    try {
      const result = await api<{ data: PracticeData; notice: string }>(
        `/api/practice/session/${id}/answer`,
        {
          method: 'POST',
          body: JSON.stringify({ item_id: item.id, answer: finalAnswer }),
        },
      );
      setData(result.data);
      setNotice(result.notice);
      setAnswer('');
      setAnswers([]);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <section className="panel empty-panel">
        <h1>{error ? 'Couldn’t open practice session' : 'Opening practice session…'}</h1>
        {error ? (
          <>
            <p>{error}</p>
            <Link className="button button-secondary" href="/practice">
              Back to Practice
            </Link>
          </>
        ) : null}
      </section>
    );
  }

  const { session, items, attempts } = data;
  const currentIndex = session.current_index;

  if (session.status === 'complete' || currentIndex >= items.length) {
    return <CompletionCard attempts={attempts} />;
  }

  const item = items[currentIndex]!;
  return (
    <>
      <div className="breadcrumbs">
        <Link href="/practice">Practice</Link>
        <span>/</span>
        <span>{session.exam_title}</span>
      </div>

      <section className="practice-progress">
        <div>
          <div className="eyebrow">
            {session.task_type === 'all' ? 'All question types' :
              `${SKILL_NAMES[session.skill] ?? 'Unspecified'} · ${ITEM_TYPES[session.task_type] ?? 'Unclassified'}`}
          </div>
          <h1>{session.exam_title}</h1>
        </div>
        <span className="progress-count">
          {currentIndex + 1} / {items.length}
        </span>
      </section>

      <div className="progress-track" role="progressbar" aria-label="Questions answered"
        aria-valuenow={currentIndex} aria-valuemax={items.length}>
        <span style={{ transform: `scaleX(${currentIndex / items.length})` }} />
      </div>

      {notice ? <ErrorAlert kind="success">{notice}</ErrorAlert> : null}
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      <PracticeQuestionCard
        item={item}
        answer={answer}
        answers={answers}
        busy={busy}
        onAnswerChange={setAnswer}
        onAnswersChange={setAnswers}
        onSubmit={(event) => void submit(event)}
      />
    </>
  );
}
