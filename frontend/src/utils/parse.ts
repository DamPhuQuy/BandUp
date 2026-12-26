import type { Choice } from '../types/common.types';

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
  ).map(option => {
    const label = option.text.trim().toUpperCase();
    if (!option.key.trim() && ['TRUE', 'FALSE', 'YES', 'NO', 'NOT GIVEN'].includes(label)) {
      return { key: label, text: '' };
    }
    return option;
  });
}
