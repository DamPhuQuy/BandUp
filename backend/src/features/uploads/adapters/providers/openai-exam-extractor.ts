import { ProviderFailure } from '../../../../shared/errors.js';
import type { Settings } from '../../../../shared/settings.js';
import {
  decodeExtractionOutput,
  EXTRACTION_SCHEMA,
  MAX_OUTPUT_TOKENS,
  SYSTEM_INSTRUCTIONS,
  USER_INSTRUCTIONS,
} from './exam-extraction-contract.js';
import type { ExtractionDocument, ExtractionStrategy } from './extraction-strategy.js';
import { postProviderJson } from './provider-http.js';

export class OpenAIExtractionStrategy implements ExtractionStrategy {
  readonly provider = 'openai';
  readonly model: string;

  constructor(private readonly settings: Settings) {
    this.model = settings.openAiModel;
  }

  isConfigured(): boolean {
    return Boolean(this.settings.openAiApiKey);
  }

  async extract({ payload, filename, mediaType }: ExtractionDocument) {
    const dataUrl = `data:${mediaType};base64,${Buffer.from(payload).toString('base64')}`;
    const documentPart = mediaType.startsWith('image/')
      ? { type: 'input_image', image_url: dataUrl, detail: 'high' }
      : {
        type: 'input_file',
        filename,
        file_data: dataUrl,
        ...(mediaType === 'application/pdf' ? { detail: 'high' } : {}),
      };

    const response = await postProviderJson(
      'https://api.openai.com/v1/responses',
      {
        model: this.model,
        store: false,
        max_output_tokens: MAX_OUTPUT_TOKENS,
        input: [
          { role: 'developer', content: [{ type: 'input_text', text: SYSTEM_INSTRUCTIONS }] },
          {
            role: 'user',
            content: [{ type: 'input_text', text: USER_INSTRUCTIONS }, documentPart],
          },
        ],
        text: {
          format: {
            type: 'json_schema',
            name: 'exam_extraction',
            strict: true,
            schema: EXTRACTION_SCHEMA,
          },
        },
      },
      { Authorization: `Bearer ${this.settings.openAiApiKey}` },
      this.provider,
    );

    if (response.status === 'incomplete') throw new ProviderFailure('incomplete_response');
    return decodeExtractionOutput(readOutputText(response));
  }
}

function readOutputText(response: Record<string, unknown>): unknown {
  if (typeof response.output_text === 'string') return response.output_text;

  const chunks: string[] = [];
  for (const item of Array.isArray(response.output) ? response.output : []) {
    if (!item || typeof item !== 'object') continue;
    const contents = (item as { content?: unknown }).content;
    for (const content of Array.isArray(contents) ? contents : []) {
      if (!content || typeof content !== 'object') continue;
      const typed = content as { type?: unknown; text?: unknown };
      if (typed.type === 'refusal') throw new ProviderFailure('refusal');
      if (typed.type === 'output_text' && typeof typed.text === 'string') chunks.push(typed.text);
    }
  }
  return chunks.join('');
}
