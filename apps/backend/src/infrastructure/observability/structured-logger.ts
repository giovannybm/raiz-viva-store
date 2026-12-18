import { randomUUID } from 'node:crypto';
import { HttpException, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { DomainError } from '../../domain/errors/domain.error';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { redactSensitive } from './pci-redaction';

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
  readonly transactionId?: string;
  readonly reference?: string;
  readonly paymentStatus?: string;
  readonly errorCode?: string;
  readonly message?: string;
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
  transactionId?: string;
  reference?: string;
  paymentStatus?: string;
} {
  if (!body || typeof body !== 'object') {
    return {};
  }
  const rec = body as Record<string, unknown>;
  return {
    ...(typeof rec.transactionId === 'string' ? { transactionId: rec.transactionId } : {}),
    ...(typeof rec.reference === 'string' ? { reference: rec.reference } : {}),
    ...(typeof rec.status === 'string' && rec.transactionId ? { paymentStatus: rec.status } : {}),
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
      originalUrl?: string;
      url?: string;
      headers?: Record<string, string | string[] | undefined>;
    }>();
    const res = http.getResponse<{
      statusCode?: number;
      setHeader?: (name: string, value: string) => void;
    }>();

    const incomingId = req.headers?.['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim().length > 0
        ? incomingId.trim().slice(0, 64)
        : randomUUID();

    res.setHeader?.('X-Request-Id', requestId);

    const startedAt = Date.now();
    const method = req.method ?? 'UNKNOWN';
    const rawPath = req.originalUrl ?? req.url ?? '/';
    const path = rawPath.split('?')[0] ?? '/';
    const service = 'raiz-viva-backend';
    const env = process.env.NODE_ENV ?? 'development';

    return next.handle().pipe(
      tap({
        next: (responseBody) => {
          if (path === '/api/v1/health') return;
          const statusCode = res.statusCode ?? 200;
          const txMeta = extractTransactionMetadata(responseBody);
          emitStructuredLog(
            {
              ts: new Date().toISOString(),
              level: statusCode >= 400 ? 'warn' : 'info',
              service,
              env,
              event: txMeta.transactionId ? 'checkout.transaction' : 'http.request',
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
          const errObj = err as {
            status?: number;
            statusCode?: number;
            code?: string;
            message?: string;
          };
          const statusCode = err instanceof DomainError ? err.httpStatus
            : err instanceof HttpException ? err.getStatus()
            : errObj?.statusCode ?? errObj?.status ?? 500;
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
              ...(typeof errObj?.code === 'string' ? { errorCode: errObj.code } : {}),
              ...(typeof errObj?.message === 'string' ? { message: errObj.message } : {}),
            },
            this.writer,
          );
        },
      }),
    );
  }
}
