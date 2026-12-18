import { of, throwError, lastValueFrom } from 'rxjs';
import { BadRequestException, type CallHandler, type ExecutionContext } from '@nestjs/common';
import { InsufficientStockError } from '../../domain/errors/domain.error';
import { redactSensitive, redactString } from './pci-redaction';
import { emitStructuredLog, RequestLoggingInterceptor } from './structured-logger';
import { initPyroscope } from './pyroscope';
import { createHttpMetrics } from './http-metrics';

describe('Backend Observability (PCI Redaction, Structured Logs & Pyroscope)', () => {
  describe('redactSensitive', () => {
    it('redacts sensitive keys and PAN-like strings while preserving transactional metadata', () => {
      const input = {
        requestId: 'req-123',
        transactionId: 'tx-456',
        reference: 'RV-TX-001',
        status: 'APPROVED',
        cardToken: 'tok_secret_123',
        email: 'customer@example.com',
        delivery: { 'dirección': 'Calle 123 # 45-67', address_line_1: 'Carrera 44' },
        nested: {
          cvc: '123',
          note: 'Attempt with 4242 4242 4242 4242 failed',
        },
        items: ['4111111111111111', 42],
      };

      expect(redactSensitive(input)).toEqual({
        requestId: 'req-123',
        transactionId: '[REDACTED]',
        reference: '[REDACTED]',
        status: 'APPROVED',
        cardToken: '[REDACTED]',
        email: '[REDACTED]',
        delivery: { 'dirección': 'cll*****', address_line_1: 'cll*****' },
        nested: {
          cvc: '[REDACTED]',
          note: 'Attempt with [REDACTED_PAN] failed',
        },
        items: ['[REDACTED_PAN]', 42],
      });
      expect(redactString('safe text')).toBe('safe text');
      expect(redactString('Contact: customer@example.com')).toBe('Contact: [REDACTED]');
      expect(redactSensitive('should not pass', 7)).toBe('[REDACTED]');
    });
  });

  describe('RequestLoggingInterceptor', () => {
    function makeHttpContext(req: Record<string, unknown>, res: Record<string, unknown>): ExecutionContext {
      return {
        getType: () => 'http',
        switchToHttp: () => ({
          getRequest: () => req,
          getResponse: () => res,
        }),
      } as unknown as ExecutionContext;
    }

    it('emits a server request ID and masked operational metadata on checkout response', async () => {
      const lines: string[] = [];
      const headers: Record<string, string> = {};
      const interceptor = new RequestLoggingInterceptor((line) => lines.push(line));

      const ctx = makeHttpContext(
        { method: 'POST', route: { path: '/api/v1/checkout' }, originalUrl: '/api/v1/checkout?foo=bar', headers: { 'x-request-id': 'req-abc' } },
        { statusCode: 201, setHeader: (k: string, v: string) => { headers[k] = v; } },
      );
      const handler: CallHandler = {
        handle: () => of({
          transactionId: 'tx-1', reference: 'RV-1', status: 'APPROVED',
          delivery: { address: 'Calle 123 # 45-67' }, customer: { email: 'customer@example.com' },
        }),
      };

      await lastValueFrom(interceptor.intercept(ctx, handler));

      expect(headers['X-Request-Id']).toMatch(/^[\da-f-]{36}$/);
      expect(lines).toHaveLength(1);
      const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(parsed).toMatchObject({
        level: 'info',
        event: 'checkout.transaction',
        requestId: headers['X-Request-Id'],
        method: 'POST',
        path: '/api/v1/checkout',
        statusCode: 201,
        paymentStatus: 'APPROVED',
        direccion: 'cll*****',
      });
      expect(lines[0]).not.toMatch(/tx-1|RV-1|req-abc|Calle 123|customer@example|foo=bar/);
    });

    it.each([
      [new InsufficientStockError(), 409],
      [new BadRequestException(), 400],
    ])('uses the mapped HTTP status for %s', async (exception, statusCode) => {
      const lines: string[] = [];
      const interceptor = new RequestLoggingInterceptor((line) => lines.push(line));
      const ctx = makeHttpContext({ method: 'POST', url: '/api/v1/checkout' }, { statusCode: 200 });
      await expect(lastValueFrom(interceptor.intercept(ctx, {
        handle: () => throwError(() => exception),
      }))).rejects.toBe(exception);
      expect(JSON.parse(lines[0]!)).toMatchObject({ statusCode, level: 'warn' });
    });

    it('skips noisy health check logs and redacts error payloads', async () => {
      const lines: string[] = [];
      const interceptor = new RequestLoggingInterceptor((line) => lines.push(line));

      const healthCtx = makeHttpContext(
        { method: 'GET', route: { path: '/api/v1/health' }, headers: {} },
        { statusCode: 200 },
      );
      await lastValueFrom(interceptor.intercept(healthCtx, { handle: () => of({ status: 'ok' }) }));
      expect(lines).toHaveLength(0);

      const errCtx = makeHttpContext(
        { method: 'POST', url: '/api/v1/checkout', headers: {} },
        { statusCode: 409 },
      );
      const err = new InsufficientStockError('Card 4242424242424242 at Calle 123 conflict');
      await expect(
        lastValueFrom(interceptor.intercept(errCtx, { handle: () => throwError(() => err) })),
      ).rejects.toThrow();

      expect(lines).toHaveLength(1);
      const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(parsed.level).toBe('warn');
      expect(parsed.errorCode).toBe('INSUFFICIENT_STOCK');
      expect(parsed.message).toBeUndefined();
      expect(lines[0]).not.toMatch(/4242424242424242|Calle 123/);
    });
  });

  it('sends the same redacted line to stdout and Loki', () => {
    const previousUrl = process.env.LOKI_PUSH_URL;
    process.env.LOKI_PUSH_URL = 'http://loki.test/push';
    const push = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    const write = jest.fn();
    try {
      emitStructuredLog({
        ts: new Date().toISOString(), level: 'info', service: 'raiz-viva-backend', env: 'test',
        event: 'checkout.transaction', requestId: 'generated-id', method: 'POST', path: '/api/v1/checkout',
        statusCode: 201, durationMs: 42, paymentStatus: 'APPROVED', direccion: 'cll*****',
      }, write);
      const line = write.mock.calls[0]![0];
      const body = JSON.parse(push.mock.calls[0]![1]!.body as string);
      expect(body.streams[0].values[0][1]).toBe(line);
      expect(JSON.parse(line)).toMatchObject({ direccion: 'cll*****' });
    } finally {
      push.mockRestore();
      if (previousUrl === undefined) delete process.env.LOKI_PUSH_URL;
      else process.env.LOKI_PUSH_URL = previousUrl;
    }
  });

  describe('initPyroscope', () => {
    it('stays disabled when PYROSCOPE_SERVER_ADDRESS is unset', () => {
      const sdk = { init: jest.fn(), start: jest.fn() };
      expect(initPyroscope({ serverAddress: '' }, sdk)).toBe(false);
      expect(sdk.init).not.toHaveBeenCalled();
    });

    it('initializes and starts Pyroscope when configured', () => {
      const sdk = { init: jest.fn(), start: jest.fn() };
      const enabled = initPyroscope(
        {
          serverAddress: 'http://pyroscope:4040',
          appName: 'raiz-viva-backend',
          basicAuthUser: 'user',
          basicAuthPassword: 'secret',
          env: 'production',
        },
        sdk,
      );
      expect(enabled).toBe(true);
      expect(sdk.init).toHaveBeenCalledWith(
        expect.objectContaining({
          serverAddress: 'http://pyroscope:4040',
          appName: 'raiz-viva-backend',
          basicAuthUser: 'user',
          basicAuthPassword: 'secret',
          tags: expect.objectContaining({
            env: 'production',
            service: 'raiz-viva-backend',
            instance: expect.any(String),
          }),
        }),
      );
      expect(sdk.start).toHaveBeenCalledTimes(1);
    });
  });

  describe('Business Prometheus Metrics', () => {
    it('tracks checkout outcomes, approved COP revenue, and webhook counts', async () => {
      const metrics = createHttpMetrics();
      metrics.recordCheckout('APPROVED', 12500000);
      metrics.recordCheckout('CONFLICT');
      metrics.recordWebhook('processed');
      metrics.recordWebhook('error');

      const exposition = await metrics.registry.metrics();
      expect(exposition).toContain('raiz_checkout_attempts_total{status="APPROVED"} 1');
      expect(exposition).toContain('raiz_checkout_attempts_total{status="CONFLICT"} 1');
      expect(exposition).toContain('raiz_checkout_revenue_cop_total 125000');
      expect(exposition).toContain('raiz_payment_webhooks_total{outcome="processed"} 1');
      expect(exposition).toContain('raiz_payment_webhooks_total{outcome="error"} 1');
    });
  });
});
