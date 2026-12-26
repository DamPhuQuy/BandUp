import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { api } from '../api/client';
import { useAuth } from '../app/auth-context';

export function Layout({ children }: { children: ReactNode }) {
  const { user, setSession } = useAuth();
  const [path, navigate] = useLocation();
  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
      setSession(null);
      navigate('/login');
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not sign out. Please try again.');
    }
  }

  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Studywell home">
          <span className="brand-mark">S</span>
          <span className="brand-name">studywell<span className="brand-dot">.</span></span>
        </Link>
        {user ? <>
          <nav className="nav-links" aria-label="Main navigation">
            <Link href="/" aria-current={path === '/' ? 'page' : path.startsWith('/uploads/') ? 'location' : undefined}>Library</Link>
            <Link href="/practice" aria-current={path === '/practice' ? 'page' : path.startsWith('/practice/') ? 'location' : undefined}>Practice</Link>
            <Link href="/history" aria-current={path === '/history' ? 'page' : undefined}>History</Link>
          </nav>
          <div className="profile"><span className="avatar">{user.display_name.slice(0, 1).toUpperCase()}</span><span>{user.display_name}</span>
            <button className="text-button" type="button" onClick={() => void logout()}>Sign out</button>
          </div>
        </> : null}
      </header>
      <main className="page">{children}</main>
      <footer className="footer">
        <span>Studywell does not estimate IELTS band scores or rate difficulty.</span>
        <span>Original files and previews are private to your account.</span>
      </footer>
    </>
  );
}

export function LoadingPage() {
  return <Layout><section className="panel empty-panel"><h1>Loading your workspace…</h1></section></Layout>;
}

export function Arrow() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M1 8h13m-5-5 5 5-5 5" />
    </svg>
  );
}

export function ErrorAlert({ children, kind = 'error' }: { children: ReactNode; kind?: 'error' | 'success' | 'info' }) {
  return <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export const SKILL_NAMES: Record<string, string> = {
  unknown: 'Unspecified', reading: 'Reading', listening: 'Listening', writing: 'Writing', speaking: 'Speaking',
};
export const ITEM_TYPES: Record<string, string> = {
  unknown: 'Unclassified', multiple_choice_single: 'Multiple choice · one answer',
  multiple_choice_multi: 'Multiple choice · multiple answers', true_false_not_given: 'True / False / Not Given',
  yes_no_not_given: 'Yes / No / Not Given', short_answer: 'Short answer',
  sentence_completion: 'Sentence completion', matching: 'Matching',
};
const UPLOAD_STATES: Record<string, string> = {
  queued: 'Queued for analysis', processing: 'Analyzing', needs_review: 'Needs review',
  complete: 'Ready for practice', failed: 'Analysis failed',
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`status status-${status}`}>{UPLOAD_STATES[status] ?? 'Unknown status'}</span>;
}

export function Breadcrumbs({ children }: { children: ReactNode }) {
  return <div className="breadcrumbs"><Link href="/">Library</Link><span>/</span>{children}</div>;
}

export function ConfirmButton({ children, message, onConfirm, disabled, className = 'button button-secondary' }: {
  children: ReactNode; message: string; onConfirm: () => void | Promise<void>; className?: string;
  disabled?: boolean;
}) {
  return <button type="button" className={className} disabled={disabled} onClick={() => { if (window.confirm(message)) void onConfirm(); }}>{children}</button>;
}
