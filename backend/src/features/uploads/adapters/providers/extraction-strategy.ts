import type { Extraction } from '../../../../shared/domain/types.js';

export type ProviderName = string;

export interface ExtractionDocument {
  payload: Uint8Array;
  filename: string;
  mediaType: string;
}

export interface ExtractionStrategy {
  readonly provider: ProviderName;
  readonly model: string;
  isConfigured(): boolean;
  extract(document: ExtractionDocument): Promise<Extraction>;
}
