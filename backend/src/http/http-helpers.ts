import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { AppError } from '../shared/errors.js';
import type { HttpAppEnv } from './http-context.js';

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self';",
  "style-src 'self';",
  "script-src 'self';",
  "img-src 'self' data:;",
  "connect-src 'self';",
  "form-action 'self';",
  "frame-ancestors 'none';",
  "base-uri 'none'",
].join(' ');

export function limitedBody(maxSize: number) {
  return bodyLimit({
    maxSize,
    onError: (context) =>
      context.json(
        {
          error: 'Request vượt giới hạn dung lượng.',
          code: 'request_too_large',
        },
        413,
      ),
  });
}

export async function readJson<Value>(
  context: Context<HttpAppEnv>,
): Promise<Value> {
  try {
    return await context.req.json<Value>();
  } catch {
    throw new AppError(
      'Nội dung request không hợp lệ.',
      400,
      'invalid_json',
    );
  }
}

export function setRefreshTokenCookie(
  context: Context<HttpAppEnv>,
  token: string,
  ttl: number,
  secure: boolean,
): void {
  const flags = [
    'Path=/api/auth',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${ttl}`,
  ];

  if (secure) flags.push('Secure');
  context.header(
    'Set-Cookie',
    `lp_refresh_token=${token}; ${flags.join('; ')}`,
  );
}

export function clearRefreshTokenCookie(
  context: Context<HttpAppEnv>,
  secure: boolean,
): void {
  const flags = [
    'Path=/api/auth',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
  ];

  if (secure) flags.push('Secure');
  context.header(
    'Set-Cookie',
    `lp_refresh_token=; ${flags.join('; ')}`,
  );
}

export function handleApiError(
  error: Error,
  context: Context<HttpAppEnv>,
): Response {
  if (error instanceof AppError) {
    return context.json(
      {
        error: error.message,
        code: error.code,
      },
      error.status as 400 | 401 | 403 | 404 | 409 | 413 | 415 | 500,
    );
  }

  if (error instanceof URIError) {
    return context.json(
      {
        error: 'Đường dẫn không hợp lệ.',
        code: 'invalid_path',
      },
      400,
    );
  }

  console.error('request failed', error.name);
  return context.json(
    {
      error: 'Đã xảy ra lỗi. Vui lòng thử lại sau.',
      code: 'internal_error',
    },
    500,
  );
}
