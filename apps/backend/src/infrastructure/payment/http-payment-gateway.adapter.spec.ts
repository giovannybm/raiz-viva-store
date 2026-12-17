import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GatewayTimeoutError,
  PaymentFailedError,
  PaymentGatewayUnavailableError,
} from '../../domain/errors/domain.error';
import type { CreateGatewayCardTransactionInput } from '../../domain/ports/payment-gateway.port';
import { HttpPaymentGatewayAdapter } from './http-payment-gateway.adapter';

const baseUrl = 'https://gateway.example.test/v1';
const publicKey = 'fixture-public';
const privateKey = 'fixture-private';
const cardToken = 'fixture-card';
const input: CreateGatewayCardTransactionInput = {
  reference: 'order-123',
  amountInCents: 9200000,
  currency: 'COP',
  customerEmail: 'buyer@example.test',
  customerFullName: 'Test Buyer',
  customerPhone: '3001234567',
  shippingAddress: {
    addressLine1: 'Calle 100', city: 'Bogotá', department: 'Bogotá D.C.',
    country: 'CO', phoneNumber: '3001234567', postalCode: '110111',
  },
  cardToken,
  installments: 1,
  acceptanceToken: 'fixture-terms',
  acceptPersonalAuth: 'fixture-data-terms',
  integritySignature: 'fixture-signature',
};
const merchant = {
  presigned_acceptance: { acceptance_token: 'terms', permalink: 'https://example.test/terms.pdf' },
  presigned_personal_data_auth: { acceptance_token: 'privacy', permalink: 'https://example.test/privacy.pdf' },
};
const transaction = {
  id: 'tx/123', reference: input.reference, amount_in_cents: input.amountInCents, currency: input.currency,
  status: 'PENDING',
};
const binding = { gatewayTransactionId: transaction.id, reference: input.reference, amountInCents: input.amountInCents, currency: input.currency };
const json = (data: unknown) => Response.json({ data });
const httpError = (status: number, detail?: string) => new Response(detail, { status });

function setup(overrides: Record<string, string> = {}) {
  const config = new ConfigService({
    PAYMENT_GATEWAY_URL: `${baseUrl}/`,
    PAYMENT_PUBLIC_KEY: publicKey,
    PAYMENT_PRIVATE_KEY: privateKey,
    ...overrides,
  });
  const fetchImpl = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
  const sleep = jest.fn(async (_ms: number) => {});
  const clock = { sleep, random: () => 0.5 };
  const adapter = new HttpPaymentGatewayAdapter(config, fetchImpl, clock);
  return { adapter, fetchImpl, sleep };
}

describe('HttpPaymentGatewayAdapter', () => {
  afterEach(() => jest.restoreAllMocks());

  it('retries merchant reads and returns both legal acceptance tokens', async () => {
    const { adapter, fetchImpl, sleep } = setup();
    jest.spyOn(AbortSignal, 'timeout');
    fetchImpl.mockResolvedValueOnce(httpError(503)).mockResolvedValueOnce(httpError(429))
      .mockResolvedValueOnce(json({ ...merchant, ignored: true }));

    expect(await adapter.getAcceptanceTokens()).toEqual({
      acceptanceToken: 'terms', acceptancePermalink: 'https://example.test/terms.pdf',
      personalDataAuthToken: 'privacy', personalDataAuthPermalink: 'https://example.test/privacy.pdf',
    });
    expect(sleep.mock.calls).toEqual([[125], [250]]);
    expect(AbortSignal.timeout).toHaveBeenCalledTimes(3);
    expect(AbortSignal.timeout).toHaveBeenCalledWith(10_000);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(url).toBe(`${baseUrl}/merchants/${publicKey}`);
      expect(init).toMatchObject({ method: 'GET', signal: expect.any(AbortSignal) });
      expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    }
  });

  it('retries merchant network failures but caps attempts at three', async () => {
    const { adapter, fetchImpl, sleep } = setup();
    fetchImpl.mockRejectedValue(new TypeError('network failure'));
    await expect(adapter.getAcceptanceTokens()).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[125], [250]]);
  });

  it.each([400, 401, 404])('does not retry merchant HTTP %i', async (status) => {
    const { adapter, fetchImpl, sleep } = setup();
    fetchImpl.mockResolvedValueOnce(httpError(status));
    await expect(adapter.getAcceptanceTokens()).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each([httpError(429), httpError(500), new TypeError('network'), new DOMException('timeout', 'TimeoutError')])(
    'retries transient status-read failures and authenticates the GET (%p)', async (failure) => {
      const { adapter, fetchImpl, sleep } = setup();
      if (failure instanceof Response) fetchImpl.mockResolvedValueOnce(failure);
      else fetchImpl.mockRejectedValueOnce(failure);
      fetchImpl.mockResolvedValueOnce(json({ ...transaction, status: 'DECLINED', status_message: 'Declined' }));
      await expect(adapter.getTransactionStatus(transaction.id)).resolves.toEqual({
        ...binding, status: 'DECLINED',
      });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      expect(sleep.mock.calls).toEqual([[125]]);
      const [url, init] = fetchImpl.mock.calls[0]!;
      expect(url).toBe(`${baseUrl}/transactions/tx%2F123`);
      expect(init).toMatchObject({ method: 'GET', signal: expect.any(AbortSignal) });
      expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${privateKey}`);
    },
  );

  it.each([400, 401, 403, 404])('does not retry transaction status permanent client or auth HTTP %i', async (status) => {
    const { adapter, fetchImpl, sleep } = setup();
    fetchImpl.mockResolvedValueOnce(httpError(status));
    await expect(adapter.getTransactionStatus(transaction.id)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('maps the authenticated card creation payload on success', async () => {
    const { adapter, fetchImpl, sleep } = setup();
    fetchImpl.mockResolvedValueOnce(json(transaction));
    await expect(adapter.createCardTransaction(input)).resolves.toEqual({
      ...binding, status: 'PENDING',
    });
    expect(sleep).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`${baseUrl}/transactions`);
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual', signal: expect.any(AbortSignal) });
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe(`Bearer ${privateKey}`);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({
      acceptance_token: 'fixture-terms', accept_personal_auth: 'fixture-data-terms',
      amount_in_cents: 9200000, currency: 'COP', customer_email: 'buyer@example.test',
      reference: 'order-123', signature: 'fixture-signature',
      payment_method: { type: 'CARD', token: cardToken, installments: 1 },
      customer_data: { full_name: 'Test Buyer', phone_number: '3001234567' },
      shipping_address: {
        address_line_1: 'Calle 100', city: 'Bogotá', region: 'Bogotá D.C.', country: 'CO',
        phone_number: '3001234567', postal_code: '110111',
      },
    });
  });

  it.each([429, 503])('never repeats a card creation on bare HTTP %i', async (status) => {
    const { adapter, fetchImpl, sleep } = setup();
    fetchImpl.mockResolvedValueOnce(httpError(status, 'overloaded'));
    await expect(adapter.createCardTransaction(input)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('never repeats a card creation on malformed JSON or malformed success payload', async () => {
    const { adapter, fetchImpl, sleep } = setup();
    fetchImpl.mockResolvedValueOnce(new Response('{invalid-json', { status: 200 }))
      .mockResolvedValueOnce(json({ ...transaction, status: 'UNKNOWN' }));
    await expect(adapter.createCardTransaction(input)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    await expect(adapter.createCardTransaction(input)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each([new DOMException('aborted', 'AbortError'), new DOMException('timed out', 'TimeoutError'), new TypeError('network')])(
    'never repeats a card creation after an ambiguous transport failure (%p)', async (failure) => {
      const { adapter, fetchImpl, sleep } = setup();
      fetchImpl.mockRejectedValueOnce(failure);
      await expect(adapter.createCardTransaction(input)).rejects.toBeInstanceOf(GatewayTimeoutError);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    },
  );

  it('never repeats a card creation when the success body times out', async () => {
    const { adapter, fetchImpl, sleep } = setup();
    const response = json(transaction);
    jest.spyOn(response, 'json').mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'));
    fetchImpl.mockResolvedValueOnce(response);
    await expect(adapter.createCardTransaction(input)).rejects.toBeInstanceOf(GatewayTimeoutError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each([400, 422, 500, 502, 504])('does not retry card creation on HTTP %i', async (status) => {
    const { adapter, fetchImpl, sleep } = setup();
    fetchImpl.mockResolvedValueOnce(httpError(status));
    await expect(adapter.createCardTransaction(input)).rejects.toBeInstanceOf(
      status < 500 ? PaymentFailedError : PaymentGatewayUnavailableError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each(['PAYMENT_GATEWAY_URL', 'PAYMENT_PUBLIC_KEY', 'PAYMENT_PRIVATE_KEY'])(
    'fails safely at request time when %s is missing', async (key) => {
      const { adapter, fetchImpl } = setup({ [key]: '' });
      await expect(adapter.getAcceptanceTokens()).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
      expect(fetchImpl).not.toHaveBeenCalled();
    },
  );

  it('rejects an insecure gateway URL without sending credentials', async () => {
    const { adapter, fetchImpl } = setup({ PAYMENT_GATEWAY_URL: 'http://gateway.example.test/v1' });
    await expect(adapter.createCardTransaction(input)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not follow or retry a card creation redirect', async () => {
    const { adapter, fetchImpl } = setup();
    fetchImpl.mockResolvedValueOnce(Response.redirect('https://other.example.test/transactions', 307));
    await expect(adapter.createCardTransaction(input)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[1]?.redirect).toBe('manual');
  });

  it('rejects malformed successful gateway payloads without retrying', async () => {
    const { adapter, fetchImpl, sleep } = setup();
    fetchImpl.mockResolvedValueOnce(json({ ...merchant, presigned_acceptance: { acceptance_token: 'terms' } }))
      .mockResolvedValueOnce(json({ ...transaction, status: 'UNKNOWN' }));
    await expect(adapter.getAcceptanceTokens()).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    await expect(adapter.getTransactionStatus(transaction.id)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('omits credentials, tokens, and raw gateway errors from diagnostics', async () => {
    const { adapter, fetchImpl } = setup();
    const sensitive = `Authorization: Bearer ${privateKey} ${cardToken}`;
    const logs = [
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {}),
    ];
    fetchImpl.mockResolvedValueOnce(httpError(503, sensitive));
    const httpErr = await adapter.createCardTransaction({ ...input, reference: cardToken }).catch((caught: unknown) => caught);
    expect(httpErr).toBeInstanceOf(PaymentGatewayUnavailableError);
    fetchImpl.mockRejectedValueOnce(new TypeError(sensitive));
    const timeoutErr = await adapter.createCardTransaction({ ...input, reference: cardToken }).catch((caught: unknown) => caught);
    expect(timeoutErr).toBeInstanceOf(GatewayTimeoutError);
    expect(logs.flatMap((logger) => logger.mock.calls)).not.toHaveLength(0);
    const diagnostics = JSON.stringify({
      httpErr, timeoutErr, logs: logs.map((logger) => logger.mock.calls),
    });
    for (const secret of [privateKey, cardToken, 'Authorization']) expect(diagnostics).not.toContain(secret);
  });

  it('bounds budgeted status reads by min(10_000, remaining), aborts stalled bodies, and disposes timers', async () => {
    let nowMs = 5_000;
    const timers = new Map<number, { due: number; fn: () => void }>();
    let nextId = 1;
    const setTimer = jest.fn((fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { due: nowMs + ms, fn });
      return id;
    });
    const clearTimer = jest.fn((handle: unknown) => {
      timers.delete(handle as number);
    });
    const { adapter, fetchImpl } = setup();
    const budget = {
      deadlineMs: nowMs + 1_200,
      now: () => nowMs,
      setTimeout: setTimer,
      clearTimeout: clearTimer,
    };

    const bodyCancel = jest.fn(async () => {});
    fetchImpl.mockImplementationOnce(async (_url, init) => {
      expect(setTimer).toHaveBeenCalledWith(expect.any(Function), 1_200);
      const signal = init?.signal as AbortSignal;
      return {
        ok: true,
        status: 200,
        body: { cancel: bodyCancel },
        json: () => new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('timeout', 'TimeoutError')), { once: true });
          // Fire the scheduled deadline timer.
          nowMs += 1_200;
          for (const [id, t] of [...timers.entries()]) {
            if (t.due <= nowMs) {
              timers.delete(id);
              t.fn();
            }
          }
        }),
      } as unknown as Response;
    });

    await expect(adapter.getTransactionStatus(transaction.id, budget)).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(bodyCancel).toHaveBeenCalledTimes(1);
    expect(clearTimer).toHaveBeenCalledTimes(1);
    expect(timers.size).toBe(0);

    // Pre-aborted signal makes zero outbound calls.
    const abortedController = new AbortController();
    abortedController.abort();
    await expect(adapter.getTransactionStatus(transaction.id, {
      ...budget,
      deadlineMs: nowMs + 5_000,
      signal: abortedController.signal,
    })).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
