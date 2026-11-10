import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Context } from 'hono';

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

export function createStaticHandler(rootDirectory: string) {
  const root = path.resolve(rootDirectory);
  return async (c: Context): Promise<Response> => {
    const requestPath = decodeURIComponent(new URL(c.req.url).pathname);
    if (requestPath === '/health') return c.json({ ok: true, service: 'studywell-local' });
    if (requestPath === '/api' || requestPath.startsWith('/api/')) {
      return c.json({ error: 'Không tìm thấy API.', code: 'not_found' }, 404);
    }
    const relative = requestPath.replace(/^\/+/, '');
    const requested = path.resolve(root, relative || 'index.html');
    if (requested !== root && !requested.startsWith(root + path.sep)) {
      return c.text('Not found', 404);
    }
    try {
      const bytes = await readFile(requested);
      const extension = path.extname(requested).toLowerCase();
      c.header('Content-Type', MIME_TYPES[extension] ?? 'application/octet-stream');
      c.header(
        'Cache-Control',
        extension && extension !== '.html' ? 'public, max-age=31536000, immutable' : 'no-store',
      );
      return c.body(new Uint8Array(bytes));
    } catch {
      if (path.extname(requestPath)) return c.text('Not found', 404);
      const index = await readFile(path.join(root, 'index.html')).catch(() => null);
      if (!index) return c.text('Frontend build not found.', 503);
      c.header('Content-Type', 'text/html; charset=utf-8');
      c.header('Cache-Control', 'no-store');
      return c.body(new Uint8Array(index));
    }
  };
}
