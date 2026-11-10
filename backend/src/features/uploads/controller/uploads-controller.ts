import { Hono } from 'hono';
import { AppError } from '../../../shared/errors.js';
import type { HttpAppEnv } from '../../../http/http-context.js';
import { limitedBody, readJson } from '../../../http/http-helpers.js';
import {
  requireAuthentication,
  requireCsrf,
  requireSameOrigin,
} from '../../../http/request-security.js';
import type { AuthService } from '../../iam/use-cases/auth-service.js';
import type { UploadService } from '../use-cases/upload-service.js';

export function createUploadsController(
  auth: AuthService,
  uploads: UploadService,
  maxUploadBytes: number,
): Hono<HttpAppEnv> {
  const controller = new Hono<HttpAppEnv>();
  const requireAuth = requireAuthentication(auth);
  const requireMutation = [
    requireAuth,
    requireSameOrigin(),
    requireCsrf(),
  ] as const;
  const smallBodyLimit = limitedBody(256 * 1024);

  controller.get('/api/uploads', requireAuth, async (context) => {
    const result = await uploads.list(context.get('auth').user.id);
    return context.json({ uploads: result });
  });

  controller.post(
    '/api/uploads',
    ...requireMutation,
    limitedBody(maxUploadBytes + 512 * 1024),
    async (context) => {
      let form: FormData;
      try {
        form = await context.req.formData();
      } catch {
        throw new AppError(
          'Không đọc được dữ liệu biểu mẫu.',
          400,
          'invalid_multipart',
        );
      }

      const file = form.get('file');
      if (!(file instanceof File)) {
        throw new AppError(
          'Chọn một file PDF, DOCX, PNG hoặc JPEG.',
          400,
          'upload_file_required',
        );
      }

      const result = await uploads.create(context.get('auth').user, {
        filename: file.name,
        payload: new Uint8Array(await file.arrayBuffer()),
        title: String(form.get('title') ?? ''),
        consent: form.get('allow_ai_processing') === 'yes',
      });

      return context.json(result, 201);
    },
  );

  controller.get('/api/uploads/:id', requireAuth, async (context) => {
    const result = await uploads.detail(
      context.get('auth').user.id,
      context.req.param('id'),
    );
    return context.json(result);
  });

  controller.get('/api/uploads/:id/source', requireAuth, async (context) => {
    const file = await uploads.source(
      context.get('auth').user.id,
      context.req.param('id'),
    );
    const filename = encodeURIComponent(file.filename)
      .replaceAll("'", '%27');

    return context.body(file.payload as Uint8Array<ArrayBuffer>, 200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
      'Content-Length': String(file.payload.byteLength),
      'Cache-Control': 'no-store',
    });
  });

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

  controller.delete(
    '/api/uploads/:id',
    ...requireMutation,
    async (context) => {
      await uploads.delete(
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
