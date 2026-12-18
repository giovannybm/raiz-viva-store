import { jest } from '@jest/globals';
import { stubGlobal, unstubAllGlobals, stubEnv, unstubAllEnvs } from '@/test/stubs';
import { ApiError, fetchJson } from './api-client';

function makeResponse(
  body: string,
  init: { status: number; statusText?: string },
): Response {
  return new Response(body, {
    status: init.status,
    statusText: init.statusText ?? '',
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api-client', () => {
  beforeEach(() => {
    stubEnv('VITE_API_BASE_URL', '/api/v1');
  });

  afterEach(() => {
    unstubAllGlobals();
    unstubAllEnvs();
  });

  it('constructs ApiError with status, code, message, and optional details', () => {
    const err = new ApiError(409, 'INSUFFICIENT_STOCK', 'Sin stock', { available: 0 });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('ApiError');
    expect(err.status).toBe(409);
    expect(err.code).toBe('INSUFFICIENT_STOCK');
    expect(err.message).toBe('Sin stock');
    expect(err.details).toEqual({ available: 0 });
  });

  it('normalizes trailing slashes in base URL and leading slashes in path', async () => {
    stubEnv('VITE_API_BASE_URL', 'https://api.raizviva.test/v1///');
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      makeResponse(JSON.stringify({ ok: true }), { status: 200 }),
    );
    stubGlobal('fetch', fetchMock);

    const data = await fetchJson<{ ok: boolean }>('health');

    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.raizviva.test/v1/health');
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
  });

  it('falls back to /api/v1 when VITE_API_BASE_URL is blank and preserves custom Accept header', async () => {
    stubEnv('VITE_API_BASE_URL', '   ');
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      makeResponse(JSON.stringify({ ok: true }), { status: 200 }),
    );
    stubGlobal('fetch', fetchMock);

    await fetchJson('/products', {
      headers: { Accept: 'application/vnd.raizviva+json' },
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/products');
    expect(new Headers(init.headers).get('Accept')).toBe('application/vnd.raizviva+json');
  });

  it('parses nested error.{code,message,details} payloads into ApiError', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      makeResponse(
        JSON.stringify({
          error: {
            code: 'COMPENSATION_PENDING',
            message: 'Reembolso manual pendiente',
            details: { transactionId: 'tx-123' },
          },
        }),
        { status: 409, statusText: 'Conflict' },
      ),
    );
    stubGlobal('fetch', fetchMock);

    await expect(fetchJson('/checkout', { method: 'POST' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 'COMPENSATION_PENDING',
      message: 'Reembolso manual pendiente',
      details: { transactionId: 'tx-123' },
    });
  });

  it('parses flat {code,message,details} error payloads into ApiError', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      makeResponse(
        JSON.stringify({
          code: 'VALIDATION_ERROR',
          message: 'Campo inválido',
          details: { field: 'email' },
        }),
        { status: 400, statusText: 'Bad Request' },
      ),
    );
    stubGlobal('fetch', fetchMock);

    await expect(fetchJson('/checkout', { method: 'POST' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Campo inválido',
      details: { field: 'email' },
    });
  });

  it('falls back to HTTP_<status> and statusText on non-JSON or empty error bodies', async () => {
    const fetchMock = jest
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('<html>502 Bad Gateway</html>', {
          status: 502,
          statusText: 'Bad Gateway',
        }),
      )
      .mockResolvedValueOnce(
        new Response('', {
          status: 500,
          statusText: '',
        }),
      );
    stubGlobal('fetch', fetchMock);

    await expect(fetchJson('/products')).rejects.toMatchObject({
      name: 'ApiError',
      status: 502,
      code: 'HTTP_502',
      message: 'Bad Gateway',
    });

    await expect(fetchJson('/products')).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
      code: 'HTTP_500',
      message: 'Ocurrió un error al comunicarse con el servidor.',
    });
  });

  it('uses statusText and default message when JSON object lacks code/message strings', async () => {
    const fetchMock = jest
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeResponse(JSON.stringify({ error: { code: 123, message: null } }), {
          status: 422,
          statusText: 'Unprocessable Entity',
        }),
      )
      .mockResolvedValueOnce(
        makeResponse(JSON.stringify({}), {
          status: 503,
          statusText: '',
        }),
      );
    stubGlobal('fetch', fetchMock);

    await expect(fetchJson('/checkout', { method: 'POST' })).rejects.toMatchObject({
      status: 422,
      code: 'HTTP_422',
      message: 'Unprocessable Entity',
    });

    await expect(fetchJson('/checkout', { method: 'POST' })).rejects.toMatchObject({
      status: 503,
      code: 'HTTP_503',
      message: 'Ocurrió un error al comunicarse con el servidor.',
    });
  });

  it('returns null when an OK response has an empty body and propagates network errors', async () => {
    const networkFailure = new TypeError('Failed to fetch');
    const fetchMock = jest
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 200 }))
      .mockRejectedValueOnce(networkFailure);
    stubGlobal('fetch', fetchMock);

    const empty = await fetchJson<null>('/noop');
    expect(empty).toBeNull();

    await expect(fetchJson('/products')).rejects.toThrow('Failed to fetch');
  });
});
