import { of, throwError, lastValueFrom } from 'rxjs';
import { BadRequestException, type CallHandler, type ExecutionContext } from '@nestjs/common';
import { InsufficientStockError } from '../../domain/errors/domain.error';
import { redactSensitive, redactString } from './pci-redaction';
import { RequestLoggingInterceptor } from './structured-logger';
import { initPyroscope } from './pyroscope';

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
        nested: {
          cvc: '123',
          note: 'Attempt with 4242 4242 4242 4242 failed',
        },
        items: ['4111111111111111', 42],
      };

      expect(redactSensitive(input)).toEqual({
        requestId: 'req-123',
        transactionId: 'tx-456',
        reference: 'RV-TX-001',
        status: 'APPROVED',
        cardToken: '[REDACTED]',
        email: '[REDACTED]',
        nested: {
          cvc: '[REDACTED]',
          note: 'Attempt with [REDACTED_PAN] failed',
        },
        items: ['[REDACTED_PAN]', 42],
      });
      expect(redactString('safe text')).toBe('safe text');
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

    it('emits structured JSON log with X-Request-Id and transaction metadata on checkout response', async () => {
      const lines: string[] = [];
      const headers: Record<string, string> = {};
      const interceptor = new RequestLoggingInterceptor((line) => lines.push(line));

      const ctx = makeHttpContext(
        { method: 'POST', originalUrl: '/api/v1/checkout?foo=bar', headers: { 'x-request-id': 'req-abc' } },
        { statusCode: 201, setHeader: (k: string, v: string) => { headers[k] = v; } },
      );
      const handler: CallHandler = {
        handle: () => of({ transactionId: 'tx-1', reference: 'RV-1', status: 'APPROVED' }),
      };

      await lastValueFrom(interceptor.intercept(ctx, handler));

      expect(headers['X-Request-Id']).toBe('req-abc');
      expect(lines).toHaveLength(1);
      const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(parsed).toMatchObject({
        level: 'info',
        event: 'checkout.transaction',
        requestId: 'req-abc',
        method: 'POST',
        path: '/api/v1/checkout',
        statusCode: 201,
        transactionId: 'tx-1',
        reference: 'RV-1',
        paymentStatus: 'APPROVED',
      });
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
        { method: 'GET', url: '/api/v1/health', headers: {} },
        { statusCode: 200 },
      );
      await lastValueFrom(interceptor.intercept(healthCtx, { handle: () => of({ status: 'ok' }) }));
      expect(lines).toHaveLength(0);

      const errCtx = makeHttpContext(
        { method: 'POST', url: '/api/v1/checkout', headers: {} },
        { statusCode: 409 },
      );
      const err = Object.assign(new Error('Card 4242424242424242 conflict'), {
        statusCode: 409,
        code: 'INSUFFICIENT_STOCK',
      });
      await expect(
        lastValueFrom(interceptor.intercept(errCtx, { handle: () => throwError(() => err) })),
      ).rejects.toThrow();

      expect(lines).toHaveLength(1);
      const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(parsed.level).toBe('warn');
      expect(parsed.errorCode).toBe('INSUFFICIENT_STOCK');
      expect(parsed.message).toBe('Card [REDACTED_PAN] conflict');
    });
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
        }),
      );
      expect(sdk.start).toHaveBeenCalledTimes(1);
    });
  });
});
