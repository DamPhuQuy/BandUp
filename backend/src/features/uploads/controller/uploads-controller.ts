import { Hono } from 'hono';
import type { HttpAppEnv } from '#http/http-context.js';
import type { AuthService } from '#features/iam/use-cases/auth-service.js';
import type { UploadService } from '#features/uploads/use-cases/upload-service.js';
import { createDocumentController } from './document-controller.js';
import { createPreviewController } from './preview-controller.js';
import { createExamItemController } from './exam-item-controller.js';

export function createUploadsController(
  auth: AuthService,
  uploads: UploadService,
  maxUploadBytes: number,
): Hono<HttpAppEnv> {
  const controller = new Hono<HttpAppEnv>();

  // Mount document, preview, and exam item slices
  controller.route('/', createDocumentController(auth, uploads, maxUploadBytes));
  controller.route('/', createPreviewController(auth, uploads));
  controller.route('/', createExamItemController(auth, uploads));

  return controller;
}
