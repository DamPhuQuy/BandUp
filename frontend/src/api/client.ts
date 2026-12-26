import type { CurrentUser } from '../types/common.types';

interface ApiErrorShape {
  error?: string;
  code?: string;
}

interface AuthTokenResponse {
  user?: CurrentUser;
  accessToken?: string;
  csrfToken?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = 'request_failed') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let accessToken = '';
let csrfToken = '';
let refreshRequest: Promise<CurrentUser> | null = null;

function setAuthTokens(
  nextAccessToken: string,
  nextCsrfToken: string,
): void {
  accessToken = nextAccessToken;
  csrfToken = nextCsrfToken;
}

export function clearAuthTokens(): void {
  setAuthTokens('', '');
}

export async function api<Value>(
  path: string,
  options: RequestInit = {},
): Promise<Value> {
  const response = await authenticatedFetch(path, options);
  const value = await readResponseBody(response);

  if (!response.ok) {
    throw createApiError(response.status, value);
  }

  updateTokensFromResponse(value);
  return value as Value;
}

export async function apiFile(path: string): Promise<Blob> {
  const response = await authenticatedFetch(path, {});
  if (!response.ok) {
    const value = await readResponseBody(response);
    throw createApiError(response.status, value);
  }

  return response.blob();
}

async function authenticatedFetch(
  path: string,
  options: RequestInit,
  retried = false,
): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const method = options.method?.toUpperCase() ?? 'GET';
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  if (response.status !== 401 || retried || isAuthenticationEndpoint(path)) {
    return response;
  }

  try {
    await refreshAccessToken();
  } catch {
    clearAuthTokens();
    notifyAuthenticationExpired();
    return response;
  }

  return authenticatedFetch(path, options, true);
}

function isAuthenticationEndpoint(path: string): boolean {
  return [
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/refresh',
  ].some((endpoint) => path.startsWith(endpoint));
}

export async function refreshAccessToken(): Promise<CurrentUser> {
  if (refreshRequest) return refreshRequest;

  const performRefresh = async () => {
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: '{}',
      credentials: 'same-origin',
    });
    const value = await readResponseBody(response);

    if (!response.ok) {
      throw createApiError(response.status, value);
    }

    const result = value as AuthTokenResponse | null;
    if (!result?.accessToken || !result.csrfToken || !result.user?.id ||
        typeof result.user.display_name !== 'string') {
      throw new ApiError('Could not refresh your session. Please sign in again.', 401);
    }

    setAuthTokens(result.accessToken, result.csrfToken);
    return result.user;
  };

  refreshRequest = typeof navigator !== 'undefined' && navigator.locks
    ? Promise.resolve(navigator.locks.request('studywell-auth-refresh', performRefresh))
    : performRefresh();

  try {
    return await refreshRequest;
  } finally {
    refreshRequest = null;
  }
}

async function readResponseBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/json')) return null;

  try {
    return await response.json();
  } catch {
    return null;
  }
}

function createApiError(status: number, value: unknown): ApiError {
  const error = value && typeof value === 'object' ? value as ApiErrorShape : {};

  return new ApiError(
    error.error ?? `Request failed (${status}).`,
    status,
    error.code,
  );
}

function updateTokensFromResponse(value: unknown): void {
  if (!value || typeof value !== 'object') return;

  const response = value as AuthTokenResponse;
  if (response.accessToken && response.csrfToken) {
    setAuthTokens(response.accessToken, response.csrfToken);
  }
}

function notifyAuthenticationExpired(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('studywell:auth-expired'));
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
