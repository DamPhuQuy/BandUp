import { Hono } from 'hono';
import type { HttpAppEnv } from '#http/http-context.js';
import { limitedBody, readJson } from '#http/http-helpers.js';
import {
  requireAuthentication,
  requireCsrf,
  requireSameOrigin,
} from '#http/request-security.js';
import type { AuthService } from '#features/iam/use-cases/auth-service.js';
import type { UploadService } from '#features/uploads/use-cases/upload-service.js';

export function createPreviewController(
  auth: AuthService,
  uploads: UploadService,
): Hono<HttpAppEnv> {
  const controller = new Hono<HttpAppEnv>();
  const requireAuth = requireAuthentication(auth);
  const requireMutation = [
    requireAuth,
    requireSameOrigin(),
    requireCsrf(),
  ] as const;
  const smallBodyLimit = limitedBody(256 * 1024);

  controller.post(
    '/api/uploads/:id/confirm',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      const body = await readJson<{ confirmed?: boolean }>(context);
      await uploads.confirmPreview(
        context.get('auth').user.id,
        context.req.param('id'),
        body.confirmed === true,
      );

      return context.json({ ok: true });
    },
  );

  controller.post(
    '/api/uploads/:id/retry-preview',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      await uploads.retry(
        context.get('auth').user.id,
        context.req.param('id'),
        true,
      );
      return context.json({ ok: true });
    },
  );

  controller.post(
    '/api/uploads/:id/retry',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      await uploads.retry(
        context.get('auth').user.id,
        context.req.param('id'),
      );
      return context.json({ ok: true });
    },
  );

  return controller;
}
