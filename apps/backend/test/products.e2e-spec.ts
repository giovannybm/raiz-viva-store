import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ProductDto, ProductListResponseDto } from '@raiz-viva/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';

describe('Products Catalog API (e2e)', () => {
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

  it('GET /api/v1/products returns all 10 seeded Raiz Viva natural products', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/products')
      .expect(200);

    const body = res.body as ProductListResponseDto;
    expect(body.total).toBe(10);
    expect(body.items).toHaveLength(10);
    expect(body.items[0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        slug: expect.any(String),
        name: expect.any(String),
        priceCents: expect.any(Number),
        stock: expect.any(Number),
        certifications: expect.any(Array),
      }),
    );
  });

  it('GET /api/v1/products?q=ashwagandha filters case-insensitively by keyword', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/products')
      .query({ q: 'ashwagandha' })
      .expect(200);

    const body = res.body as ProductListResponseDto;
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.items.some((p) => p.slug === 'ashwagandha-ksm66')).toBe(true);
  });

  it('GET /api/v1/products?category=Adaptógenos filters by exact category', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/products')
      .query({ category: 'Adaptógenos' })
      .expect(200);

    const body = res.body as ProductListResponseDto;
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.items.every((p) => p.category === 'Adaptógenos')).toBe(true);
  });

  it('GET /api/v1/products?certification=Orgánico filters by certification array', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/products')
      .query({ certification: 'Orgánico' })
      .expect(200);

    const body = res.body as ProductListResponseDto;
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.items.every((p) => p.certifications.includes('Orgánico'))).toBe(
      true,
    );
  });

  it('GET /api/v1/products?sort=price_asc and sort=price_desc order by priceCents', async () => {
    const ascRes = await request(app.getHttpServer())
      .get('/api/v1/products')
      .query({ sort: 'price_asc' })
      .expect(200);
    const ascPrices = (ascRes.body as ProductListResponseDto).items.map(
      (p) => p.priceCents,
    );
    expect(ascPrices).toEqual([...ascPrices].sort((a, b) => a - b));

    const descRes = await request(app.getHttpServer())
      .get('/api/v1/products')
      .query({ sort: 'price_desc' })
      .expect(200);
    const descPrices = (descRes.body as ProductListResponseDto).items.map(
      (p) => p.priceCents,
    );
    expect(descPrices).toEqual([...descPrices].sort((a, b) => b - a));
  });

  it('GET /api/v1/products/:idOrSlug resolves by slug and by UUID transparently', async () => {
    const slugRes = await request(app.getHttpServer())
      .get('/api/v1/products/ashwagandha-ksm66')
      .expect(200);

    const bySlug = slugRes.body as ProductDto;
    expect(bySlug.slug).toBe('ashwagandha-ksm66');
    expect(bySlug.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    const uuidRes = await request(app.getHttpServer())
      .get(`/api/v1/products/${bySlug.id}`)
      .expect(200);

    expect(uuidRes.body).toEqual(bySlug);
  });

  it('GET /api/v1/products/non-existent-slug returns 404 PRODUCT_NOT_FOUND', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/products/non-existent-slug')
      .expect(404);

    expect(res.body).toEqual(
      expect.objectContaining({
        statusCode: 404,
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found',
        path: '/api/v1/products/non-existent-slug',
      }),
    );
  });

  it('GET /api/v1/products?unknownParam=1 returns 400 VALIDATION_ERROR', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/products')
      .query({ unknownParam: '1' })
      .expect(400);

    expect(res.body).toEqual(
      expect.objectContaining({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
      }),
    );
  });
});
