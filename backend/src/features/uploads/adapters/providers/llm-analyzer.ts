import type { DocumentAnalyzer } from '#features/uploads/ports/upload-ports.js';
import { ProviderFailure } from '#shared/errors.js';
import type { ExtractionStrategy } from './extraction-strategy.js';

export class LlmAnalyzer implements DocumentAnalyzer {
  constructor(private readonly strategies: readonly ExtractionStrategy[]) {}

  async analyze(payload: Uint8Array, filename: string, mediaType: string) {
    const errors: string[] = [];
    const document = { payload, filename, mediaType };

    for (const [index, strategy] of this.strategies.entries()) {
      if (!strategy.isConfigured()) {
        errors.push(`${strategy.provider}:not_configured`);
        continue;
      }
      try {
        return {
          provider: strategy.provider,
          model: strategy.model,
          extraction: await strategy.extract(document),
        };
      } catch (error) {
        const code = failureCode(error);
        errors.push(`${strategy.provider}:${code}`);
        const attempt = index === 0 ? 'primary' : 'fallback';
        console.warn(`${attempt} extraction failed`, { provider: strategy.provider, code });
      }
    }

    throw new ProviderFailure(errors.join(';'));
  }
}

function failureCode(error: unknown): string {
  return error instanceof ProviderFailure ? error.code : 'invalid_output';
}
