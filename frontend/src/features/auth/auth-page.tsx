import { type FormEvent, useState } from 'react';
import { Link, Redirect, useLocation } from 'wouter';
import { api, messageOf } from '../../api/client';
import { useAuth } from '../../app/auth-context';
import type { CurrentUser } from '../../types/common.types';
import { ErrorAlert, Layout } from '../../components/layout';
import { AuthAside } from './components/auth-aside';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const registering = mode === 'register';
  const title = registering ? 'Create account' : 'Sign in';
  const { user, loading, setSession } = useAuth();
  const [, navigate] = useLocation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Redirect to="/" />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || busy) return;
    setError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ user: CurrentUser }>(`/api/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify({
          email: form.get('email'),
          password: form.get('password'),
          displayName: form.get('display_name'),
        }),
      });
      setSession(result.user);
      navigate('/');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout>
      <section className="auth-wrap">
        <AuthAside />
        <div className="auth-card">
          <div className="eyebrow">STUDYWELL</div>
          <h2>{title}</h2>
          {error ? <ErrorAlert>{error}</ErrorAlert> : null}
          <form className="stack-form" onSubmit={(event) => void submit(event)}>
            {registering ? (
              <label>
                Display name
                <input
                  name="display_name"
                  autoComplete="name"
                  maxLength={60}
                  required
                />
              </label>
            ) : null}
            <label>
              Email
              <input
                type="email"
                name="email"
                autoComplete="email"
                maxLength={254}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                autoComplete={registering ? 'new-password' : 'current-password'}
                minLength={10}
                maxLength={128}
                required
              />
            </label>
            <button
              className="button button-primary button-wide"
              type="submit"
              disabled={loading || busy}
            >
              {busy ? 'Please wait…' : title} <span aria-hidden="true">→</span>
            </button>
          </form>
          {registering ? (
            <p className="auth-switch">
              Already have an account? <Link href="/login">Sign in</Link>
            </p>
          ) : (
            <p className="auth-switch">
              New to Studywell? <Link href="/register">Create account</Link>
            </p>
          )}
          <p className="fine-print">
            Your documents and extracted questions are private to your account.
          </p>
        </div>
      </section>
    </Layout>
  );
}
