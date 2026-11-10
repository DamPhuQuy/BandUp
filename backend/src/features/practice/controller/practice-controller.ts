import { Hono } from 'hono';
import type { HttpAppEnv } from '../../../http/http-context.js';
import { limitedBody, readJson } from '../../../http/http-helpers.js';
import {
  requireAuthentication,
  requireCsrf,
  requireSameOrigin,
} from '../../../http/request-security.js';
import type { AuthService } from '../../iam/use-cases/auth-service.js';
import type { PracticeService } from '../use-cases/practice-service.js';

export function createPracticeController(
  auth: AuthService,
  practice: PracticeService,
): Hono<HttpAppEnv> {
  const controller = new Hono<HttpAppEnv>();
  const requireAuth = requireAuthentication(auth);
  const requireMutation = [
    requireAuth,
    requireSameOrigin(),
    requireCsrf(),
  ] as const;
  const smallBodyLimit = limitedBody(256 * 1024);

  controller.get('/api/practice/options', requireAuth, async (context) => {
    const result = await practice.options(context.get('auth').user.id);
    return context.json(result);
  });

  controller.post(
    '/api/practice/start',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      const body = await readJson<{
        upload_id?: string;
        skill?: string;
        task_type?: string;
      }>(context);
      const result = await practice.start(context.get('auth').user, {
        uploadId: body.upload_id ?? '',
        skill: body.skill ?? '',
        taskType: body.task_type ?? '',
      });

      return context.json(result, 201);
    },
  );

  controller.get(
    '/api/practice/session/:id',
    requireAuth,
    async (context) => {
      const result = await practice.get(
        context.get('auth').user.id,
        context.req.param('id'),
      );
      return context.json(result);
    },
  );

  controller.post(
    '/api/practice/session/:id/answer',
    ...requireMutation,
    smallBodyLimit,
    async (context) => {
      const body = await readJson<{
        item_id?: string;
        answer?: string;
        answers?: string[];
      }>(context);
      const answer = Array.isArray(body.answers) ? body.answers.join(',') : body.answer ?? '';
      const result = await practice.submit(
        context.get('auth').user.id,
        context.req.param('id'),
        body.item_id ?? '',
        answer,
      );

      return context.json(result);
    },
  );

  controller.get('/api/history', requireAuth, async (context) => {
    const rows = await practice.history(context.get('auth').user.id);
    return context.json({ rows });
  });

  return controller;
}
