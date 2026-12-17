import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PAYMENT_GATEWAY_PORT } from '../src/domain/ports/payment-gateway.port';
import { HttpPaymentGatewayAdapter } from '../src/infrastructure/payment/http-payment-gateway.adapter';
import { PrismaService } from '../src/infrastructure/persistence/prisma.service';
import { configureApp } from '../src/main';

const route = '/api/v1/checkout/acceptance';
const merchantUrl = 'https://gateway.example.test/v1/merchants/fixture-public';
const terms = { acceptance_token: 'fixture-terms', permalink: 'https://example.test/terms.pdf' };
const privacy = { acceptance_token: 'fixture-privacy', permalink: 'https://example.test/privacy.pdf' };

describe('Checkout acceptance API', () => {
  let app: INestApplication;
  let outboundFetch: jest.SpiedFunction<typeof fetch>;

  beforeAll(async () => {
    outboundFetch = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Unexpected outbound fetch'));
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService).useValue(new ConfigService({
        PAYMENT_GATEWAY_URL: 'https://gateway.example.test/v1',
        PAYMENT_PUBLIC_KEY: 'fixture-public',
        PAYMENT_PRIVATE_KEY: 'fixture-private',
      }))
      .overrideProvider(PrismaService).useValue({})
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(() => outboundFetch.mockClear());

  afterAll(async () => {
    await app?.close();
    outboundFetch?.mockRestore();
  });

  it('returns both acceptance policies through the real gateway adapter', async () => {
    outboundFetch.mockResolvedValueOnce(Response.json({
      data: { presigned_acceptance: terms, presigned_personal_data_auth: privacy },
    }));
    const response = await request(app.getHttpServer()).get(route);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      acceptanceToken: terms.acceptance_token,
      acceptancePermalink: terms.permalink,
      personalDataAuthToken: privacy.acceptance_token,
      personalDataAuthPermalink: privacy.permalink,
    });
    expect(app.get(PAYMENT_GATEWAY_PORT)).toBeInstanceOf(HttpPaymentGatewayAdapter);
    expect(outboundFetch).toHaveBeenCalledTimes(1);
    expect(outboundFetch).toHaveBeenCalledWith(merchantUrl, expect.objectContaining({ method: 'GET' }));
  });

  it('returns a sanitized 502 envelope when the gateway rejects the request', async () => {
    outboundFetch.mockResolvedValueOnce(new Response('upstream diagnostic fixture', { status: 401 }));
    const response = await request(app.getHttpServer()).get(route).expect(502);
    expect(response.body).toMatchObject({
      statusCode: 502,
      code: 'PAYMENT_GATEWAY_UNAVAILABLE',
      message: 'Payment gateway is temporarily unavailable',
      timestamp: expect.any(String),
      path: route,
    });
    expect(response.text).not.toContain('upstream diagnostic fixture');
    expect(outboundFetch).toHaveBeenCalledTimes(1);
  });
});
