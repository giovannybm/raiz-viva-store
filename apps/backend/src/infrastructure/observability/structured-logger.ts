import { randomUUID } from 'node:crypto';
import { HttpException, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { DomainError } from '../../domain/errors/domain.error';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { ADDRESS_MASK, redactSensitive } from './pci-redaction';
import { getActiveMetricsRecorder } from './http-metrics';

const PAYMENT_STATES = new Set(['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED']);
const HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

export interface StructuredLogEntry {
  readonly ts: string;
  readonly level: 'info' | 'warn' | 'error';
  readonly service: string;
  readonly env: string;
  readonly event: string;
  readonly requestId: string;
  readonly method: string;
  readonly path: string;
  readonly statusCode: number;
  readonly durationMs: number;
  readonly paymentStatus?: string;
  readonly errorCode?: string;
  readonly direccion?: typeof ADDRESS_MASK;
}

export function emitStructuredLog(
  entry: StructuredLogEntry,
  writer: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
): void {
  const sanitized = redactSensitive(entry) as StructuredLogEntry;
  const serialized = JSON.stringify(sanitized);
  writer(serialized);

  const lokiPushUrl = process.env.LOKI_PUSH_URL?.trim();
  if (lokiPushUrl) {
    const ns = `${Date.now()}000000`;
    void fetch(lokiPushUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        streams: [
          {
            stream: { service: sanitized.service, env: sanitized.env, level: sanitized.level },
            values: [[ns, serialized]],
          },
        ],
      }),
      signal: AbortSignal.timeout(2000),
    }).catch(() => undefined);
  }
}

function extractTransactionMetadata(body: unknown): {
  paymentStatus?: string;
  direccion?: typeof ADDRESS_MASK;
} {
  if (!body || typeof body !== 'object') {
    return {};
  }
  const rec = body as Record<string, unknown>;
  if (typeof rec.transactionId !== 'string' || typeof rec.status !== 'string' || !PAYMENT_STATES.has(rec.status)) {
    return {};
  }
  const delivery = rec.delivery as { address?: unknown } | undefined;
  return {
    paymentStatus: rec.status,
    ...(typeof delivery?.address === 'string' && delivery.address.length > 0 ? { direccion: ADDRESS_MASK } : {}),
  };
}

export class RequestLoggingInterceptor implements NestInterceptor {
  constructor(
    private readonly writer: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const req = http.getRequest<{
      method?: string;
      route?: { path?: unknown };
    }>();
    const res = http.getResponse<{
      statusCode?: number;
      setHeader?: (name: string, value: string) => void;
    }>();

    // Never allow a client-controlled header to inject identifiers or text into Loki.
    const requestId = randomUUID();

    res.setHeader?.('X-Request-Id', requestId);

    const startedAt = Date.now();
    const method = req.method && HTTP_METHODS.has(req.method) ? req.method : 'UNKNOWN';
    const path = typeof req.route?.path === 'string' ? req.route.path : 'unmatched';
    const service = 'raiz-viva-backend';
    const env = process.env.NODE_ENV ?? 'development';

    return next.handle().pipe(
      tap({
        next: (responseBody) => {
          if (path === '/api/v1/health' || path === '/api/v1/health/live') return;
          const statusCode = res.statusCode ?? 200;
          const txMeta = extractTransactionMetadata(responseBody);
          const metrics = getActiveMetricsRecorder();
          if (metrics) {
            if (method === 'POST' && path === '/api/v1/checkout' && txMeta.paymentStatus) {
              const totalInCents = (responseBody as { totalInCents?: unknown } | undefined)?.totalInCents;
              metrics.recordCheckout(txMeta.paymentStatus, typeof totalInCents === 'number' ? totalInCents : undefined);
            } else if (method === 'POST' && path === '/api/v1/payments/events') {
              metrics.recordWebhook('processed');
            }
          }
          emitStructuredLog(
            {
              ts: new Date().toISOString(),
              level: statusCode >= 400 ? 'warn' : 'info',
              service,
              env,
              event: txMeta.paymentStatus ? 'checkout.transaction' : 'http.request',
              requestId,
              method,
              path,
              statusCode,
              durationMs: Date.now() - startedAt,
              ...txMeta,
            },
            this.writer,
          );
        },
        error: (err: unknown) => {
          const statusCode = err instanceof DomainError ? err.httpStatus
            : err instanceof HttpException ? err.getStatus() : 500;
          const errorCode = err instanceof DomainError ? err.code
            : err instanceof HttpException ? 'HTTP_ERROR' : 'INTERNAL_SERVER_ERROR';
          const metrics = getActiveMetricsRecorder();
          if (metrics) {
            if (method === 'POST' && path === '/api/v1/checkout') {
              metrics.recordCheckout(statusCode === 409 ? 'CONFLICT' : 'ERROR');
            } else if (method === 'POST' && path === '/api/v1/payments/events') {
              metrics.recordWebhook('error');
            }
          }
          emitStructuredLog(
            {
              ts: new Date().toISOString(),
              level: statusCode >= 500 ? 'error' : 'warn',
              service,
              env,
              event: 'http.error',
              requestId,
              method,
              path,
              statusCode,
              durationMs: Date.now() - startedAt,
              errorCode,
            },
            this.writer,
          );
        },
      }),
    );
  }
}
