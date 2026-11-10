import type { CloudflareEnv } from './bindings.js';
import { requireJwtSecret, type Settings } from '../../shared/settings.js';

function positiveInt(
  value: string | undefined,
  fallback: number,
  maximum: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;

  return Math.max(1, Math.min(parsed, maximum));
}

export function loadCloudflareSettings(env: CloudflareEnv): Settings {
  return {
    maxUploadBytes: positiveInt(
      env.LP_MAX_UPLOAD_MB,
      20,
      100,
    ) * 1024 * 1024,
    refreshTokenTtlSeconds: positiveInt(
      env.LP_SESSION_HOURS,
      24,
      24 * 30,
    ) * 60 * 60,
    secureCookies: env.LP_SECURE_COOKIES === undefined
      ? true
      : ['1', 'true', 'yes'].includes(env.LP_SECURE_COOKIES.toLowerCase()),
    jwtSecret: requireJwtSecret(env.JWT_SECRET),
    openAiApiKey: (env.OPENAI_API_KEY ?? '').trim(),
    geminiApiKey: (env.GEMINI_API_KEY ?? '').trim(),
    openAiModel: (env.OPENAI_MODEL ?? 'gpt-6-luna').trim(),
    geminiModel: (env.GEMINI_MODEL ?? 'gemini-3.8-flash').trim(),
  };
}
