import { viteEnv } from '@/lib/vite-env';
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface BackendErrorShape {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  error?: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };
}

function resolveApiBaseUrl(): string {
  const configured = viteEnv.VITE_API_BASE_URL;
  const base =
    typeof configured === 'string' && configured.trim().length > 0
      ? configured.trim()
      : '/api/v1';
  return base.replace(/\/+$/, '');
}

function extractErrorPayload(body: unknown, status: number, statusText: string): {
  code: string;
  message: string;
  details?: unknown;
} {
  if (body && typeof body === 'object') {
    const candidate = body as BackendErrorShape;
    const nested = candidate.error && typeof candidate.error === 'object' ? candidate.error : null;

    const code =
      (nested && typeof nested.code === 'string' && nested.code) ||
      (typeof candidate.code === 'string' && candidate.code) ||
      `HTTP_${status}`;

    const message =
      (nested && typeof nested.message === 'string' && nested.message) ||
      (typeof candidate.message === 'string' && candidate.message) ||
      statusText ||
      'Ocurrió un error al comunicarse con el servidor.';

    const details = nested?.details ?? candidate.details;
    return { code, message, details };
  }

  return {
    code: `HTTP_${status}`,
    message: statusText || 'Ocurrió un error al comunicarse con el servidor.',
  };
}

const DEV_GET_RETRY_DELAYS_MS = [500, 1000, 1500, 2500] as const;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shouldRetryDevProxy(
  method: string,
  status: number | null,
  hasJsonBody: boolean,
): boolean {
  if (!viteEnv.DEV || viteEnv.MODE === 'test') {
    return false;
  }
  if (method !== 'GET') {
    return false;
  }
  // Network failure (status === null) or Vite proxy 500/502/503/504 without JSON error payload
  if (status === null) {
    return true;
  }
  return !hasJsonBody && (status === 500 || status === 502 || status === 503 || status === 504);
}

export async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${resolveApiBaseUrl()}${normalizedPath}`;
  const method = (init?.method ?? 'GET').toUpperCase();

  const headers = new Headers(init?.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  for (let attempt = 0; ; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers,
      });
    } catch (error) {
      if (
        attempt < DEV_GET_RETRY_DELAYS_MS.length &&
        shouldRetryDevProxy(method, null, false)
      ) {
        await wait(DEV_GET_RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw error;
    }

    const text = await response.text();
    let parsed: unknown = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      if (
        attempt < DEV_GET_RETRY_DELAYS_MS.length &&
        shouldRetryDevProxy(method, response.status, parsed !== null)
      ) {
        await wait(DEV_GET_RETRY_DELAYS_MS[attempt]);
        continue;
      }

      const { code, message, details } = extractErrorPayload(
        parsed,
        response.status,
        response.statusText,
      );
      throw new ApiError(response.status, code, message, details);
    }

    return parsed as T;
  }
}
