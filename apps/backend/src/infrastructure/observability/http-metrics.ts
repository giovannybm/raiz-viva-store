import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { collectDefaultMetrics, Histogram, Registry } from '@prometheus-io/client';

type RoutedRequest = IncomingMessage & { route?: { path?: unknown } };

const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

export function createHttpMetrics() {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const duration = new Histogram({
    name: 'raiz_http_request_duration_seconds',
    help: 'Duration and count of completed API requests, excluding health probes.',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25],
    registers: [registry],
  });

  function middleware(request: RoutedRequest, response: ServerResponse, next: () => void): void {
    const path = request.url?.split('?')[0];
    if (path?.startsWith('/api/v1/') && path.replace(/\/$/, '') !== '/api/v1/health') {
      const started = process.hrtime.bigint();
      response.once('finish', () => {
        const route = request.route?.path;
        duration.observe({
          method: request.method && METHODS.has(request.method) ? request.method : 'OTHER',
          route: typeof route === 'string' ? route : 'unmatched',
          status: String(response.statusCode),
        }, Number(process.hrtime.bigint() - started) / 1e9);
      });
    }
    next();
  }

  function createListener() {
    return createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== '/metrics') {
        response.writeHead(404).end();
        return;
      }
      void registry.metrics().then((body) => {
        response.writeHead(200, { 'Content-Type': registry.contentType }).end(body);
      }).catch(() => response.writeHead(503).end());
    });
  }

  return { middleware, createListener };
}
