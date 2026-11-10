import { type FormEvent, useState } from 'react';
import { Link, Redirect, useLocation } from 'wouter';
import { api, messageOf } from '../api/client';
import { useAuth } from '../app/auth-context';
import { ErrorAlert, Layout } from '../components/layout';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const registering = mode === 'register';
  const title = registering ? 'Tạo tài khoản' : 'Đăng nhập';
  const { user, setSession } = useAuth();
  const [, navigate] = useLocation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <Redirect to='/' />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{
        user: NonNullable<typeof user>;
        accessToken: string;
        csrfToken: string;
      }>(`/api/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify({
          email: form.get('email'),
          password: form.get('password'),
          displayName: form.get('display_name'),
        }),
      });
      setSession(result);
      navigate('/');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout>
      <section className='auth-wrap'>
        <div className='auth-aside'>
          <div className='eyebrow'>HỌC THEO CÁCH CỦA BẠN</div>
          <h1>
            Đề của bạn.<br />
            <em>Lộ trình của bạn.</em>
          </h1>
          <p>
            Tải tài liệu lên, rà soát nội dung được trích xuất, rồi luyện tập theo từng kỹ năng và
            dạng câu hỏi.
          </p>
          <div className='auth-note'>
            <span className='note-icon'>✳</span>
            <span>Không tự gắn band hoặc độ khó chưa được xác nhận.</span>
          </div>
        </div>
        <div className='auth-card'>
          <div className='eyebrow'>STUDYWELL</div>
          <h2>{title}</h2>
          {error ? <ErrorAlert>{error}</ErrorAlert> : null}
          <form className='stack-form' onSubmit={(event) => void submit(event)}>
            {registering
              ? (
                <label>
                  Tên hiển thị<input
                    name='display_name'
                    autoComplete='name'
                    maxLength={60}
                    required
                  />
                </label>
              )
              : null}
            <label>
              Email<input type='email' name='email' autoComplete='email' maxLength={254} required />
            </label>
            <label>
              Mật khẩu<input
                type='password'
                name='password'
                autoComplete={registering ? 'new-password' : 'current-password'}
                minLength={10}
                maxLength={128}
                required
              />
            </label>
            <button className='button button-primary button-wide' type='submit' disabled={busy}>
              {busy ? 'Đang xử lý…' : title} <span aria-hidden='true'>→</span>
            </button>
          </form>
          {registering
            ? (
              <p className='auth-switch'>
                Đã có tài khoản? <Link href='/login'>Đăng nhập</Link>
              </p>
            )
            : (
              <p className='auth-switch'>
                Chưa có tài khoản? <Link href='/register'>Tạo tài khoản</Link>
              </p>
            )}
          <p className='fine-print'>
            Tài liệu và nội dung đã phân tích được lưu riêng theo tài khoản của bạn.
          </p>
        </div>
      </section>
    </Layout>
  );
}
