export interface Settings {
  maxUploadBytes: number;
  refreshTokenTtlSeconds: number;
  secureCookies: boolean;
  jwtSecret: string;
  openAiApiKey: string;
  geminiApiKey: string;
  openAiModel: string;
  geminiModel: string;
}

export function requireJwtSecret(value: string | undefined): string {
  const secret = value?.trim() ?? '';
  const secretBytes = new TextEncoder().encode(secret).byteLength;

  if (secretBytes < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.');
  }

  return secret;
}
