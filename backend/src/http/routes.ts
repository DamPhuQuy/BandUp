import { Hono } from 'hono';
import type { Settings } from '../shared/settings.js';
import { createIamController } from '../features/iam/controller/iam-controller.js';
import type { AuthService } from '../features/iam/use-cases/auth-service.js';
import { createPracticeController } from '../features/practice/controller/practice-controller.js';
import type { PracticeService } from '../features/practice/use-cases/practice-service.js';
import { createUploadsController } from '../features/uploads/controller/uploads-controller.js';
import type { UploadService } from '../features/uploads/use-cases/upload-service.js';
import { handleApiError } from './http-helpers.js';
import type { HttpAppEnv } from './http-context.js';

export interface HttpServices {
  auth: AuthService;
  uploads: UploadService;
  practice: PracticeService;
  settings: Settings;
}

export function createHttpApplication(
  services: HttpServices,
): Hono<HttpAppEnv> {
  const api = new Hono<HttpAppEnv>();
  api.onError(handleApiError);

  api.get('/health', (context) =>
    context.json({
      ok: true,
      service: 'studywell-local',
    }));

  api.get('/api/config', (context) =>
    context.json({
      maxUploadBytes: services.settings.maxUploadBytes,
    }));

  api.route(
    '/',
    createIamController(services.auth, services.settings),
  );
  api.route(
    '/',
    createUploadsController(
      services.auth,
      services.uploads,
      services.settings.maxUploadBytes,
    ),
  );
  api.route(
    '/',
    createPracticeController(services.auth, services.practice),
  );

  return api;
}
