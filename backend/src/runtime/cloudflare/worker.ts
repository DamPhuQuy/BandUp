import { Hono } from 'hono';
import {
  CryptoTokenService,
  ScryptPasswordHasher,
} from '../../features/iam/adapters/node/security.js';
import { HonoJwtTokenService } from '../../features/iam/adapters/jwt/hono-jwt-token-service.js';
import { AuthService } from '../../features/iam/use-cases/auth-service.js';
import { PracticeService } from '../../features/practice/use-cases/practice-service.js';
import { FileSignatureUploadValidator } from '../../features/uploads/adapters/upload-validation.js';
import { R2StorageAdapter } from '../../features/uploads/adapters/cloudflare/r2-storage.js';
import {
  GeminiExtractionStrategy,
} from '../../features/uploads/adapters/providers/gemini-exam-extractor.js';
import { LlmAnalyzer } from '../../features/uploads/adapters/providers/llm-analyzer.js';
import {
  OpenAIExtractionStrategy,
} from '../../features/uploads/adapters/providers/openai-exam-extractor.js';
import { UploadAnalysisService } from '../../features/uploads/use-cases/upload-analysis-service.js';
import { UploadService } from '../../features/uploads/use-cases/upload-service.js';
import { createHttpApplication } from '../../http/routes.js';
import type { HttpAppEnv } from '../../http/http-context.js';
import { CONTENT_SECURITY_POLICY, handleApiError } from '../../http/http-helpers.js';
import { D1PlatformRepository } from './adapters/d1-platform-repository.js';
import { CloudflareAnalysisQueue } from './adapters/analysis-queue.js';
import type { AnalysisMessage, CloudflareEnv, QueueBatch } from './bindings.js';
import { loadCloudflareSettings } from './settings.js';

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

function createRuntime(env: CloudflareEnv) {
  const settings = loadCloudflareSettings(env);
  const repository = new D1PlatformRepository(env.DB);
  const storage = new R2StorageAdapter(env.UPLOADS, env.PREVIEWS);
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
  const queue = new CloudflareAnalysisQueue(env.ANALYSIS_QUEUE);
  const analysis = new UploadAnalysisService(
    repository,
    storage,
    analyzer,
  );
  const uploads = new UploadService(
    repository,
    storage,
    queue,
    analyzer,
    new FileSignatureUploadValidator(),
    {
      create: () => crypto.randomUUID(),
      sha256: async (payload) => {
        const digest = await crypto.subtle.digest('SHA-256', payload as BufferSource);
        return Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('');
      },
    },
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

    if (
      context.req.path.startsWith('/api/') ||
      context.req.path === '/api' ||
      context.req.path === '/health'
    ) {
      context.header('Cache-Control', 'no-store');
    }

    if (settings.secureCookies) {
      context.header(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
    }
  });

  app.route('/', api);
  app.notFound(async (context) => {
    if (!context.req.path.startsWith('/api/') && env.ASSETS) {
      return env.ASSETS.fetch(context.req.raw);
    }

    return context.json(
      {
        error: 'Không tìm thấy đường dẫn.',
        code: 'not_found',
      },
      404,
    );
  });
  app.onError(handleApiError);

  return {
    app,
    analysis,
    repository,
  };
}

export default {
  async fetch(request: Request, env: CloudflareEnv): Promise<Response> {
    return createRuntime(env).app.fetch(request, env);
  },

  async queue(
    batch: QueueBatch<AnalysisMessage>,
    env: CloudflareEnv,
  ): Promise<void> {
    const runtime = createRuntime(env);

    for (const message of batch.messages) {
      const body: unknown = message.body;
      if (!isAnalysisMessage(body)) {
        console.error('invalid analysis queue message');
        message.ack();
        continue;
      }

      try {
        const result = await runtime.analysis.process(
          body.uploadId,
          body.attemptId,
        );

        if (result === 'busy') {
          message.retry({ delaySeconds: 60 });
        } else {
          message.ack();
        }
      } catch (error) {
        const name = error instanceof Error ? error.name : 'unknown';
        console.error('analysis queue delivery failed', name);
        message.retry({ delaySeconds: 60 });
      }
    }
  },

  async scheduled(
    _controller: unknown,
    env: CloudflareEnv,
  ): Promise<void> {
    const runtime = createRuntime(env);
    const now = Math.floor(Date.now() / 1000);
    await runtime.repository.deleteExpiredRefreshTokens(now);
    const jobs = await runtime.repository.listRecoverableAnalysisJobs(now);

    for (const job of jobs) {
      await env.ANALYSIS_QUEUE.send({
        uploadId: job.uploadId,
        attemptId: job.attemptId,
      });
    }
  },
};

function isAnalysisMessage(value: unknown): value is AnalysisMessage {
  if (!value || typeof value !== 'object') return false;

  const message = value as Record<string, unknown>;
  return (
    typeof message.uploadId === 'string' &&
    UUID_PATTERN.test(message.uploadId) &&
    typeof message.attemptId === 'string' &&
    UUID_PATTERN.test(message.attemptId)
  );
}
