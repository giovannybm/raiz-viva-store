import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHttpMetrics } from './http-metrics';

it('exports final API status and route templates without raw URLs or health probes', async () => {
  const metrics = createHttpMetrics();
  const exporter = metrics.createListener().listen(0, '127.0.0.1');
  const api = createServer((req, res) => {
    const routed = Object.assign(req, { route: undefined as { path: string } | undefined });
    metrics.middleware(routed, res, () => {
      if (req.url?.startsWith('/api/v1/products/')) {
        routed.route = { path: '/api/v1/products/:id' };
        res.writeHead(409).end();
      } else res.writeHead(404).end();
    });
  }).listen(0, '127.0.0.1');
  const base = (address: AddressInfo) => `http://127.0.0.1:${address.port}`;
  try {
    await Promise.all([once(exporter, 'listening'), once(api, 'listening')]);
    const origin = base(api.address() as AddressInfo);
    await fetch(`${origin}/api/v1/products/dont-export-this?private=query`);
    await fetch(`${origin}/api/v1/missing`);
    await fetch(`${origin}/api/v1/health`);
    await fetch(`${origin}/api/docs`);
    const internal = base(exporter.address() as AddressInfo);
    const response = await fetch(`${internal}/metrics`);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toMatch(/raiz_http_request_duration_seconds_count\{method="GET",route="\/api\/v1\/products\/:id",status="409"\} 1/);
    expect(text).toMatch(/raiz_http_request_duration_seconds_count\{method="GET",route="unmatched",status="404"\} 1/);
    expect(text).not.toMatch(/dont-export-this|private=query|\/api\/v1\/health|\/api\/docs/);
    expect((await fetch(`${internal}/api/v1/products`)).status).toBe(404);
  } finally {
    exporter.close();
    api.close();
  }
});
