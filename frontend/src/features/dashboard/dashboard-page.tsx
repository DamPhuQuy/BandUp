import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { api, messageOf } from '../../api/client';
import { useAuth } from '../../app/auth-context';
import { ErrorAlert } from '../../components/layout';
import type { UploadSummary } from '../../types/upload.types';
import { StatsGrid } from './components/stats-grid';
import { UploadPanel } from './components/upload-panel';
import { LibraryPanel } from './components/library-panel';

export function DashboardPage() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [uploads, setUploads] = useState<UploadSummary[]>([]);
  const [maxMb, setMaxMb] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [libraryError, setLibraryError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api<{ uploads: UploadSummary[] }>('/api/uploads', { signal })
      .then(result => {
        if (signal.aborted) return;
        setUploads(result.uploads);
        setLoaded(true);
      })
      .catch(reason => { if (!signal.aborted) setLibraryError(messageOf(reason)); });
    api<{ maxUploadBytes: number }>('/api/config', { signal })
      .then(config => setMaxMb(Math.floor(config.maxUploadBytes / (1024 * 1024))))
      .catch(reason => { if (!signal.aborted) setError(messageOf(reason)); });
    return () => controller.abort();
  }, []);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ id: string }>('/api/uploads', {
        method: 'POST',
        body: form,
      });
      navigate(`/uploads/${result.id}`);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  const ready = uploads.filter((item) => item.status === 'complete').length;
  const totalItems = uploads.reduce((sum, item) => sum + Number(item.item_count), 0);

  return (
    <>
      <section className="welcome">
        <div>
          <div className="eyebrow">YOUR STUDY SPACE</div>
          <h1>Hello, {user?.display_name ?? 'there'}</h1>
          <p>Choose a document or focus on one skill in a short practice session.</p>
        </div>
        <Link className="button button-ghost" href="/practice">
          Go to practice <span>→</span>
        </Link>
      </section>

      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      <StatsGrid
        loaded={loaded}
        uploadCount={uploads.length}
        totalItems={totalItems}
        readyCount={ready}
      />

      <section className="dashboard-grid">
        <UploadPanel maxMb={maxMb} busy={busy} onUpload={handleUpload} />
        <LibraryPanel uploads={uploads} loaded={loaded} hasReady={ready > 0} error={libraryError} />
      </section>

      <section className="notice-strip">
        <p>
          Check the skill and question type suggested by AI before you approve each question.
          Studywell does not rate difficulty or predict IELTS band scores.
        </p>
      </section>
    </>
  );
}
