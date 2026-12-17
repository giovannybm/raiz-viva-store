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
  const configured = import.meta.env.VITE_API_BASE_URL;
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

export async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${resolveApiBaseUrl()}${normalizedPath}`;

  const headers = new Headers(init?.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  const response = await fetch(url, {
    ...init,
    headers,
  });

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
    const { code, message, details } = extractErrorPayload(
      parsed,
      response.status,
      response.statusText,
    );
    throw new ApiError(response.status, code, message, details);
  }

  return parsed as T;
}
