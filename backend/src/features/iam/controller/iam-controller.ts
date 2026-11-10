import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { AppError } from '../../../shared/errors.js';
import type { Settings } from '../../../shared/settings.js';
import type { HttpAppEnv } from '../../../http/http-context.js';
import {
  clearRefreshTokenCookie,
  limitedBody,
  readJson,
  setRefreshTokenCookie,
} from '../../../http/http-helpers.js';
import {
  requireAuthentication,
  requireCsrf,
  requireSameOrigin,
} from '../../../http/request-security.js';
import type { AuthResult, AuthService } from '../use-cases/auth-service.js';

const REFRESH_COOKIE = 'lp_refresh_token';

export function createIamController(
  auth: AuthService,
  settings: Settings,
): Hono<HttpAppEnv> {
  const controller = new Hono<HttpAppEnv>();
  const smallBodyLimit = limitedBody(256 * 1024);
  const requireMutation = [
    requireAuthentication(auth),
    requireSameOrigin(),
    requireCsrf(),
  ] as const;

  controller.post(
    '/api/auth/register',
    requireSameOrigin(),
    smallBodyLimit,
    async (context) => {
      const body = await readJson<{
        email?: string;
        displayName?: string;
        password?: string;
      }>(context);
      const result = await auth.register({
        email: body.email ?? '',
        displayName: body.displayName ?? '',
        password: body.password ?? '',
      });

      await auth.revokeRefreshToken(getCookie(context, REFRESH_COOKIE));
      setRefreshTokenCookie(
        context,
        result.refreshToken,
        settings.refreshTokenTtlSeconds,
        settings.secureCookies,
      );

      return context.json(authenticationResponse(result), 201);
    },
  );

  controller.post(
    '/api/auth/login',
    requireSameOrigin(),
    smallBodyLimit,
    async (context) => {
      const body = await readJson<{
        email?: string;
        password?: string;
      }>(context);
      const result = await auth.login({
        email: body.email ?? '',
        password: body.password ?? '',
      });

      await auth.revokeRefreshToken(getCookie(context, REFRESH_COOKIE));
      setRefreshTokenCookie(
        context,
        result.refreshToken,
        settings.refreshTokenTtlSeconds,
        settings.secureCookies,
      );

      return context.json(authenticationResponse(result));
    },
  );

  controller.get(
    '/api/auth/me',
    requireAuthentication(auth),
    async (context) =>
      context.json({
        user: context.get('auth').user,
        csrfToken: context.get('auth').csrfToken,
      }),
  );

  controller.post(
    '/api/auth/refresh',
    requireSameOrigin(),
    smallBodyLimit,
    async (context) => {
      const result = await auth.refresh(getCookie(context, REFRESH_COOKIE));
      if (!result) {
        clearRefreshTokenCookie(context, settings.secureCookies);
        throw new AppError(
          'Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.',
          401,
          'refresh_token_invalid',
        );
      }

      setRefreshTokenCookie(
        context,
        result.refreshToken,
        settings.refreshTokenTtlSeconds,
        settings.secureCookies,
      );

      return context.json(authenticationResponse(result));
    },
  );

  controller.post(
    '/api/auth/logout',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      await auth.logout(getCookie(context, REFRESH_COOKIE));
      clearRefreshTokenCookie(context, settings.secureCookies);
      return context.json({ ok: true });
    },
  );

  return controller;
}

function authenticationResponse(result: AuthResult) {
  return {
    user: result.user,
    accessToken: result.accessToken,
    csrfToken: result.csrfToken,
  };
}
