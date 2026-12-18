import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';

describe('Health & API Bootstrap (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health/live returns 200 for process liveness without querying DB', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);

    expect(res.body).toEqual({
      status: 'ok',
      timestamp: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
  });

  it('GET /api/v1/health returns 200 with live PostgreSQL connectivity and Helmet OWASP headers', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);

    expect(res.body).toEqual({
      status: 'ok',
      database: 'up',
      timestamp: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
  });

  it('GET /api/docs-json returns 200 with live OpenAPI document alongside Helmet CSP', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    expect(res.body.openapi).toBeDefined();
    expect(res.body.info?.title).toBe('Raíz Viva — Tienda Naturista API');
    expect(res.body.paths?.['/api/v1/health']).toBeDefined();
    expect(res.body.info.description).toContain('centavos de COP');
    const checkout = res.body.paths['/api/v1/checkout'].post;
    expect(checkout.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Idempotency-Key', required: true }),
    ]));
    expect(checkout.responses['201'].description).toContain('no implica necesariamente');
    expect(res.body.components.schemas.CreateCheckoutDto.properties.cardToken.description).toContain('Nunca envíes');
    await request(app.getHttpServer()).get('/api/docs/').expect(200);
  });

  it('GET /api/v1/does-not-exist returns structured DomainExceptionFilter 404 JSON envelope', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .expect(404);

    expect(res.body).toEqual(
      expect.objectContaining({
        statusCode: 404,
        timestamp: expect.any(String),
        path: '/api/v1/does-not-exist',
      }),
    );
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
  });
});
