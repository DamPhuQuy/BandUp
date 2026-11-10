import type { Context, MiddlewareHandler } from 'hono';
import { AppError } from '../shared/errors.js';
import type { AuthService } from '../features/iam/use-cases/auth-service.js';
import type { HttpAppEnv } from './http-context.js';

function isSameOrigin(context: Context<HttpAppEnv>): boolean {
  const host = (context.req.header('host') ?? '').toLowerCase();
  if (!host) return false;

  const origin = context.req.header('origin');
  const referer = context.req.header('referer');
  const value = origin || referer;
  if (!value) return false;

  try {
    const parsed = new URL(value);
    return (
      ['http:', 'https:'].includes(parsed.protocol) &&
      parsed.host.toLowerCase() === host
    );
  } catch {
    return false;
  }
}

export function requireSameOrigin(): MiddlewareHandler<HttpAppEnv> {
  return async (context, next) => {
    if (!isSameOrigin(context)) {
      throw new AppError(
        'Nguồn gửi request không hợp lệ.',
        403,
        'origin_rejected',
      );
    }

    await next();
  };
}

export function requireAuthentication(
  auth: AuthService,
): MiddlewareHandler<HttpAppEnv> {
  return async (context, next) => {
    const authorization = context.req.header('authorization') ?? '';
    const bearerToken = /^Bearer ([^\s]+)$/i.exec(authorization)?.[1];
    const current = await auth.current(bearerToken);
    if (!current) {
      throw new AppError(
        'Phiên đăng nhập đã hết hạn.',
        401,
        'authentication_required',
      );
    }

    context.set('auth', {
      user: current.user,
      csrfToken: current.csrfToken,
    });

    await next();
  };
}

export function requireCsrf(): MiddlewareHandler<HttpAppEnv> {
  return async (context, next) => {
    const expected = context.get('auth').csrfToken;
    const actual = context.req.header('x-csrf-token') ?? '';

    if (!constantTimeEquals(expected, actual)) {
      throw new AppError(
        'Phiên biểu mẫu đã hết hạn. Tải lại trang rồi thử lại.',
        403,
        'csrf_rejected',
      );
    }

    await next();
  };
}

function constantTimeEquals(expected: string, actual: string): boolean {
  let difference = expected.length ^ actual.length;
  const length = Math.max(expected.length, actual.length);

  for (let index = 0; index < length; index += 1) {
    const expectedCode = expected.charCodeAt(index) || 0;
    const actualCode = actual.charCodeAt(index) || 0;
    difference |= expectedCode ^ actualCode;
  }

  return difference === 0;
}
