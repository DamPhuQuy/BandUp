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

  async function load() {
    try {
      const [result, config] = await Promise.all([
        api<{ uploads: UploadSummary[] }>('/api/uploads'),
        api<{ maxUploadBytes: number }>('/api/config'),
      ]);
      setUploads(result.uploads);
      setMaxMb(Math.floor(config.maxUploadBytes / (1024 * 1024)));
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
          <div className="eyebrow">GÓC HỌC TẬP CỦA BẠN</div>
          <h1>Chào {user?.display_name ?? 'bạn'}</h1>
          <p>Tổ chức đề thành những phiên luyện nhỏ, vừa với mục tiêu hôm nay.</p>
        </div>
        <Link className="button button-ghost" href="/practice">
          Vào luyện tập <span>→</span>
        </Link>
      </section>

      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      <StatsGrid
        uploadCount={uploads.length}
        totalItems={totalItems}
        readyCount={ready}
      />

      <section className="dashboard-grid">
        <UploadPanel maxMb={maxMb} busy={busy} onUpload={handleUpload} />
        <LibraryPanel uploads={uploads} loaded={loaded} hasReady={ready > 0} />
      </section>

      <section className="notice-strip">
        <p>
          Skill và dạng câu hỏi do LLM đề xuất, cần bạn kiểm tra trước khi duyệt. Bản này không đánh giá độ khó hoặc dự đoán band IELTS.
        </p>
      </section>
    </>
  );
}
