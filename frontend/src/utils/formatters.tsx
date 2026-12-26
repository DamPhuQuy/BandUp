import type { SourceRef } from '../types/common.types';

export function countLabel(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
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
    source.page ? `Page ${source.page}` : '',
    source.line ? `Line ${source.line}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  if (!where && !source.excerpt) return null;

  return (
    <small className="source-location">
      {label ? `${label} · ` : ''}
      {where}
      {source.excerpt ? (
        <> <span className="source-excerpt">“{source.excerpt}”</span></>
      ) : null}
    </small>
  );
}
