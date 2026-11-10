import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { api } from '../api/client';
import { useAuth } from '../app/auth-context';

export function Layout({ children }: { children: ReactNode }) {
  const { user, setSession } = useAuth();
  const [, navigate] = useLocation();
  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
      setSession(null);
      navigate('/login');
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Không thể đăng xuất.');
    }
  }

  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">S</span><span>studywell<span className="brand-dot">.</span></span></Link>
        {user ? <>
          <nav className="nav-links" aria-label="Điều hướng chính">
            <Link href="/">Thư viện</Link><Link href="/practice">Luyện tập</Link><Link href="/history">Lịch sử</Link>
          </nav>
          <div className="profile"><span className="avatar">{user.display_name.slice(0, 1).toUpperCase()}</span><span>{user.display_name}</span>
            <button className="text-button" type="button" onClick={() => void logout()}>Đăng xuất</button>
          </div>
        </> : null}
      </header>
      <main className="page">{children}</main>
      <footer className="footer"><span>Studywell · Không có điểm band hoặc độ khó được xác nhận trong bản MVP này.</span><span>File gốc và preview được lưu riêng; nội dung chỉ gửi đến AI API khi bạn đồng ý lúc upload.</span></footer>
    </>
  );
}

export function LoadingPage() {
  return <Layout><section className="panel empty-panel"><div className="eyebrow">STUDYWELL</div><h1>Đang tải không gian học tập…</h1></section></Layout>;
}

export function ErrorAlert({ children, kind = 'error' }: { children: ReactNode; kind?: 'error' | 'success' | 'info' }) {
  return <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export const SKILL_NAMES: Record<string, string> = {
  unknown: 'Chưa xác định', reading: 'Reading', listening: 'Listening', writing: 'Writing', speaking: 'Speaking',
};
export const ITEM_TYPES: Record<string, string> = {
  unknown: 'Chưa phân loại', multiple_choice_single: 'Multiple choice · một đáp án',
  multiple_choice_multi: 'Multiple choice · nhiều đáp án', true_false_not_given: 'True / False / Not Given',
  yes_no_not_given: 'Yes / No / Not Given', short_answer: 'Short answer',
  sentence_completion: 'Sentence completion', matching: 'Matching',
};
export const UPLOAD_STATES: Record<string, string> = {
  queued: 'Đang chờ phân tích', processing: 'Đang phân tích', needs_review: 'Cần bạn rà soát',
  complete: 'Sẵn sàng luyện tập', failed: 'Phân tích chưa thành công',
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`status status-${status}`}>{UPLOAD_STATES[status] ?? 'Trạng thái không xác định'}</span>;
}

export function Breadcrumbs({ children }: { children: ReactNode }) {
  return <div className="breadcrumbs"><Link href="/">Thư viện</Link><span>/</span>{children}</div>;
}

export function ConfirmButton({ children, message, onConfirm, className = 'button button-secondary' }: {
  children: ReactNode; message: string; onConfirm: () => void | Promise<void>; className?: string;
}) {
  return <button type="button" className={className} onClick={() => { if (window.confirm(message)) void onConfirm(); }}>{children}</button>;
}
