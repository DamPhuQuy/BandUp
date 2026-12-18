import type { Choice, SourceRef } from '../types/common.types';

export function parsedJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function decodeOptions(value: string): Choice[] {
  const parsed = parsedJson<unknown>(value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (item): item is Choice =>
      item !== null &&
      typeof item === 'object' &&
      typeof item.key === 'string' &&
      typeof item.text === 'string',
  );
}

export function providerName(provider: string): string {
  const names: Record<string, string> = {
    openai: 'OpenAI',
    gemini: 'Gemini',
  };
  return names[provider] ?? provider;
}

export function locationNote(source: SourceRef | undefined, label = '') {
  if (!source) return null;
  const where = [
    source.page ? `trang ${source.page}` : '',
    source.line ? `dòng ${source.line}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  if (!where && !source.excerpt) return null;

  return (
    <small className="source-location">
      {label ? `${label}: ` : ''}
      {where}
      {source.excerpt ? (
        <> <span className="source-excerpt">“{source.excerpt}”</span></>
      ) : null}
    </small>
  );
}
