import path from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { requireJwtSecret, type Settings } from '../../shared/settings.js';

const DEFAULT_DATA_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../var/learning-platform',
);

export interface NodeSettings extends Settings {
  dataDir: string;
  host: string;
  port: number;
}

function positiveInt(
  value: string | undefined,
  fallback: number,
  maximum: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;

  return Math.max(1, Math.min(parsed, maximum));
}

export function loadSettings(
  env: NodeJS.ProcessEnv = process.env,
): NodeSettings {
  const configuredDataDir = env.LP_DATA_DIR;
  const expandedDataDir = configuredDataDir?.replace(
    /^~(?=\/|$)/,
    homedir(),
  );

  return {
    dataDir: path.resolve(expandedDataDir ?? DEFAULT_DATA_DIR),
    host: env.LP_HOST ?? '127.0.0.1',
    port: positiveInt(env.LP_PORT, 8000, 65535),
    maxUploadBytes: positiveInt(env.LP_MAX_UPLOAD_MB, 20, 100) * 1024 * 1024,
    refreshTokenTtlSeconds: positiveInt(env.LP_SESSION_HOURS, 24, 24 * 30) * 60 * 60,
    secureCookies: ['1', 'true', 'yes'].includes(
      (env.LP_SECURE_COOKIES ?? '0').toLowerCase(),
    ),
    jwtSecret: requireJwtSecret(env.JWT_SECRET),
    openAiApiKey: (env.OPENAI_API_KEY ?? '').trim(),
    geminiApiKey: (env.GEMINI_API_KEY ?? '').trim(),
    openAiModel: (env.OPENAI_MODEL ?? '').trim(),
    geminiModel: (env.GEMINI_MODEL ?? '').trim(),
  };
}
