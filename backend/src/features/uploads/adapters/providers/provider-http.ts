import { ProviderFailure } from '../../../../shared/errors.js';
import type { ProviderName } from './extraction-strategy.js';

const REQUEST_TIMEOUT_MS = 150_000;

export async function postProviderJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  provider: ProviderName,
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ProviderFailure('network_error');
  }

  if (!response.ok) throw new ProviderFailure(`http_${response.status}`);

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    throw new ProviderFailure('invalid_response');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ProviderFailure(`${provider}_invalid_response`);
  }
  return value as Record<string, unknown>;
}
