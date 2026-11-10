import path from 'node:path';
import { Hono } from 'hono';
import { SQLitePlatformRepository } from './adapters/database/sqlite-platform-repository.js';
import { NodeAnalysisQueue } from './adapters/analysis-queue.js';
import {
  CryptoTokenService,
  ScryptPasswordHasher,
} from '../../features/iam/adapters/node/security.js';
import { HonoJwtTokenService } from '../../features/iam/adapters/jwt/hono-jwt-token-service.js';
import { AuthService } from '../../features/iam/use-cases/auth-service.js';
import { PracticeService } from '../../features/practice/use-cases/practice-service.js';
import { FileSignatureUploadValidator } from '../../features/uploads/adapters/upload-validation.js';
import { NodeUploadIdentity } from '../../features/uploads/adapters/node/upload-identity.js';
import {
  GeminiExtractionStrategy,
} from '../../features/uploads/adapters/providers/gemini-exam-extractor.js';
import { LlmAnalyzer } from '../../features/uploads/adapters/providers/llm-analyzer.js';
import {
  OpenAIExtractionStrategy,
} from '../../features/uploads/adapters/providers/openai-exam-extractor.js';
import { LocalStorageAdapter } from '../../features/uploads/adapters/local/local-storage.js';
import { UploadAnalysisService } from '../../features/uploads/use-cases/upload-analysis-service.js';
import { UploadService } from '../../features/uploads/use-cases/upload-service.js';
import { createHttpApplication } from '../../http/routes.js';
import type { HttpAppEnv } from '../../http/http-context.js';
import { CONTENT_SECURITY_POLICY } from '../../http/http-helpers.js';
import { createStaticHandler } from '../../http/static.js';
import { loadSettings } from './settings.js';

export async function createApplication(
  env: NodeJS.ProcessEnv = process.env,
) {
  const settings = loadSettings(env);
  const storage = new LocalStorageAdapter(settings.dataDir);
  await storage.prepare();

  const repository = await SQLitePlatformRepository.open(settings);
  await repository.deleteExpiredRefreshTokens(Math.floor(Date.now() / 1000));

  const passwords = new ScryptPasswordHasher();
  const tokens = new CryptoTokenService();
  const accessTokens = new HonoJwtTokenService(settings.jwtSecret);
  const analyzer = new LlmAnalyzer([
    new OpenAIExtractionStrategy(settings),
    new GeminiExtractionStrategy(settings),
  ]);

  const auth = new AuthService(
    repository,
    passwords,
    tokens,
    accessTokens,
    settings.refreshTokenTtlSeconds,
  );
  const analysis = new UploadAnalysisService(
    repository,
    storage,
    analyzer,
  );
  const queue = new NodeAnalysisQueue(analysis, repository);
  const uploads = new UploadService(
    repository,
    storage,
    queue,
    analyzer,
    new FileSignatureUploadValidator(),
    new NodeUploadIdentity(),
    settings,
  );
  const practice = new PracticeService(repository);
  const api = createHttpApplication({
    auth,
    uploads,
    practice,
    settings,
  });

  const app = new Hono<HttpAppEnv>();
  app.use('*', async (context, next) => {
    await next();
    context.header('X-Content-Type-Options', 'nosniff');
    context.header('Referrer-Policy', 'same-origin');
    context.header('X-Frame-Options', 'DENY');
    context.header('Content-Security-Policy', CONTENT_SECURITY_POLICY);

    const isPrivatePath = context.req.path.startsWith('/api/') ||
      context.req.path === '/api' ||
      context.req.path === '/health';
    if (isPrivatePath) context.header('Cache-Control', 'no-store');

    if (settings.secureCookies) {
      context.header(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
    }
  });

  app.route('/', api);
  app.notFound((context) =>
    context.json(
      {
        error: 'Không tìm thấy đường dẫn.',
        code: 'not_found',
      },
      404,
    )
  );

  if (env.NODE_ENV === 'production') {
    const frontendDir = env.FRONTEND_DIST_DIR ??
      path.resolve(process.cwd(), 'frontend/dist');
    app.get('*', createStaticHandler(frontendDir));
  }

  app.onError((error, context) => {
    console.error('http application error', error.name);
    return context.json(
      {
        error: 'Đã xảy ra lỗi. Vui lòng thử lại sau.',
        code: 'internal_error',
      },
      500,
    );
  });

  await queue.start();
  return {
    app,
    queue,
    repository,
    settings,
  };
}
