import assert from 'node:assert/strict';
import test from 'node:test';
import { api, clearAuthTokens, refreshAccessToken } from '../src/api/client.ts';

test('concurrent session restores share one refresh and use its credentials', async (t) => {
  t.after(clearAuthTokens);
  const user = { id: '1', display_name: 'Minh', email: 'user@example.test' };
  const fetch = t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path === '/api/auth/refresh') {
      assert.equal(options.method, 'POST');
      assert.equal(options.credentials, 'same-origin');
      return Response.json({ user, accessToken: 'token', csrfToken: 'csrf' });
    }
    assert.equal(options.headers.get('Authorization'), 'Bearer token');
    assert.equal(options.headers.get('X-CSRF-Token'), 'csrf');
    return Response.json({ ok: true });
  });
  assert.deepEqual(await Promise.all([refreshAccessToken(), refreshAccessToken()]), [user, user]);
  assert.equal(fetch.mock.callCount(), 1);
  await api('/api/auth/logout', { method: 'POST' });
});

test('an incomplete refresh cannot restore a session', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ accessToken: 'token', csrfToken: 'csrf' }));
  await assert.rejects(refreshAccessToken(), { status: 401 });
});
