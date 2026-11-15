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

export function createExamItemController(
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

  controller.get('/api/uploads/:id', requireAuth, async (context) => {
    const result = await uploads.detail(
      context.get('auth').user.id,
      context.req.param('id'),
    );
    return context.json(result);
  });

  controller.post(
    '/api/uploads/:id/approve-bulk',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      const result = await uploads.bulkApprove(
        context.get('auth').user.id,
        context.req.param('id'),
      );
      const notice = getBulkApprovalNotice(result);
      return context.json({ ...result, notice });
    },
  );

  controller.post(
    '/api/uploads/:id/items',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      await uploads.addManualItem(
        context.get('auth').user.id,
        context.req.param('id'),
      );
      return context.json({ ok: true });
    },
  );

  controller.post(
    '/api/items/:id/review',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      const body = await readJson<Record<string, unknown>>(context);
      const result = await uploads.reviewItem(
        context.get('auth').user.id,
        context.req.param('id'),
        body,
      );
      return context.json(result);
    },
  );

  return controller;
}

function getBulkApprovalNotice(result: {
  approved: number;
  skipped: number;
}): string {
  if (result.approved && result.skipped) {
    return `Đã duyệt ${result.approved} câu. ${result.skipped} câu còn lại cần bạn rà soát.`;
  }

  if (result.approved) {
    return `Đã duyệt ${result.approved} câu.`;
  }

  if (result.skipped) {
    return `Chưa duyệt câu nào. ${result.skipped} câu còn lại cần bạn rà soát.`;
  }

  return 'Không có câu nào đang chờ duyệt.';
}
