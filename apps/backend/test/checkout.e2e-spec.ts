import { createHash, randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  BASE_FEE_CENTS, calculateOrderTotalCents, calculateShippingCents, checkoutResultSchema,
  type CreateCheckoutRequestDto, type TransactionStatus,
} from '@raiz-viva/shared';
import request from 'supertest';
import { PAYMENT_GATEWAY_PORT, type CreateGatewayCardTransactionInput, type PaymentGatewayPort } from '../src/domain/ports/payment-gateway.port';
import { TRANSACTION_REPOSITORY_PORT, type TransactionRepositoryPort } from '../src/domain/ports/transaction.repository.port';
import { PrismaService } from '../src/infrastructure/persistence/prisma.service';

const checkoutRoute = '/api/v1/checkout';
const eventsRoute = '/api/v1/payments/events';
const txnRoute = (id: string) => `/api/v1/transactions/${id}`;
const integrity = 'fixture-checkout-integrity';
const events = 'fixture-checkout-events';
const config = {
  PAYMENT_INTEGRITY_SECRET: integrity, PAYMENT_EVENTS_SECRET: events,
  PAYMENT_POLL_BASE_DELAY_MS: '1', PAYMENT_POLL_MAX_DELAY_MS: '5', PAYMENT_POLL_MAX_ATTEMPTS: '2',
};
const acceptance = {
  acceptanceToken: 'fixture-terms', acceptancePermalink: 'https://example.test/terms',
  personalDataAuthToken: 'fixture-privacy', personalDataAuthPermalink: 'https://example.test/privacy',
};

function transactionEvent(transaction: { reference: string; totalAmountCents: number; gatewayTransactionId: string | null }) {
  const timestamp = Math.floor(Date.now() / 1000);
  const id = transaction.gatewayTransactionId;
  const amount = transaction.totalAmountCents;
  return {
    event: 'transaction.updated', timestamp, environment: 'test', sent_at: new Date().toISOString(),
    data: { transaction: {
      id, status: 'APPROVED', reference: transaction.reference, amount_in_cents: amount,
      currency: 'COP', payment_method: { type: 'CARD', extra: { metadata: 'accepted and ignored' } },
    } },
    signature: {
      properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'],
      checksum: createHash('sha256').update(`${id}APPROVED${amount}${timestamp}${events}`).digest('hex'),
    },
  };
}

describe('Checkout API with PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let productId: string;
  let priceCents: number;
  let startingStock: number;
  let input: CreateCheckoutRequestDto;
  let outbound: jest.SpiedFunction<typeof fetch>;
  let nextStatus: TransactionStatus;
  let gatewayId: string;
  let submitted: CreateGatewayCardTransactionInput | undefined;
  const oldConfig = new Map<string, string | undefined>();

  const gatewayResponse = (details: CreateGatewayCardTransactionInput, status: TransactionStatus) => ({
    gatewayTransactionId: gatewayId, reference: details.reference,
    amountInCents: details.amountInCents, currency: details.currency, status,
  });
  const gateway = {
    getAcceptanceTokens: jest.fn(async () => acceptance),
    createCardTransaction: jest.fn(async (details: CreateGatewayCardTransactionInput) => {
      submitted = details;
      return gatewayResponse(details, nextStatus);
    }),
    getTransactionStatus: jest.fn(async (id: string) => {
      if (id !== gatewayId || !submitted) throw new Error('Unexpected simulated payment lookup');
      return gatewayResponse(submitted, nextStatus);
    }),
  } satisfies PaymentGatewayPort;

  beforeAll(async () => {
    for (const [key, value] of Object.entries(config)) {
      oldConfig.set(key, process.env[key]);
      process.env[key] = value;
    }
    outbound = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('External requests are disabled in checkout tests'));
    // ConfigModule reads the environment when AppModule is imported.
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/main');
    const dbUrl = URL.parse(process.env.DATABASE_URL ?? '');
    if (!dbUrl || !['localhost', '127.0.0.1', '[::1]'].includes(dbUrl.hostname) ||
        dbUrl.searchParams.has('host') || dbUrl.searchParams.has('hostaddr')) {
      throw new Error('Checkout e2e requires a local PostgreSQL test database');
    }
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PAYMENT_GATEWAY_PORT).useValue(gateway).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    const product = await prisma.product.findUniqueOrThrow({ where: { slug: 'infusion-manzanilla-lavanda' } });
    productId = product.id;
    priceCents = product.priceCents;
  });

  const stock = async () => (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock;

  beforeEach(async () => {
    startingStock = await stock();
    gatewayId = randomUUID();
    submitted = undefined;
    nextStatus = 'APPROVED';
    jest.clearAllMocks();
    input = {
      items: [{ productId, quantity: 1 }, { productId, quantity: 2 }],
      customer: { fullName: 'Test Buyer', email: `checkout-${randomUUID()}@example.test`, phone: '3001234567' },
      delivery: { address: 'Calle 100', city: 'Bogotá', department: 'Bogotá' },
      cardToken: 'fixture-card', installments: 1,
      acceptanceToken: acceptance.acceptanceToken, acceptPersonalAuth: acceptance.personalDataAuthToken,
    };
  });

  afterEach(async () => {
    if (prisma && input) {
      // Revert only this test's approved deductions, never overwrite the live stock snapshot.
      await prisma.$transaction(async (tx) => {
        const customers = await tx.customer.findMany({ where: { email: input.customer.email }, select: { id: true } });
        const owned = { customerId: { in: customers.map(({ id }) => id) } };
        const decrements = await tx.transactionItem.aggregate({
          where: { productId, transaction: { ...owned, status: 'APPROVED' } }, _sum: { quantity: true },
        });
        if (decrements._sum.quantity) {
          await tx.product.update({ where: { id: productId }, data: { stock: { increment: decrements._sum.quantity } } });
        }
        await tx.paymentReconciliationCase.deleteMany({ where: { transaction: owned } });
        await tx.transaction.deleteMany({ where: owned });
        await tx.delivery.deleteMany({ where: owned });
        await tx.customer.deleteMany({ where: { email: input.customer.email } });
      });
      expect(await stock()).toBe(startingStock);
    }
    expect(outbound).not.toHaveBeenCalled();
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      outbound?.mockRestore();
      for (const [key, value] of oldConfig) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  const api = () => request(app.getHttpServer());
  const submit = (key = randomUUID()) => api().post(checkoutRoute).set('Idempotency-Key', key).send(input);
  const placePending = async () => {
    nextStatus = 'PENDING';
    const response = await submit().expect(201);
    const result = checkoutResultSchema.parse(response.body);
    expect(result.status).toBe('PENDING');
    expect(gateway.getTransactionStatus).toHaveBeenCalledTimes(2);
    expect(await stock()).toBe(startingStock);
    return result;
  };

  it('returns acceptance tokens from the simulated gateway', async () => {
    const response = await api().get(`${checkoutRoute}/acceptance`).expect(200);
    expect(response.body).toEqual(acceptance);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(gateway.getAcceptanceTokens).toHaveBeenCalledTimes(1);
  });

  it('rejects negative quantities, client prices, card fields, and invalid nested objects', async () => {
    const malformed = [
      { items: [{ productId, quantity: -1 }] }, { items: [{ productId, quantity: 1, unitPriceCents: 1 }] },
      { cardNumber: 'not-a-token', cvc: 'not-a-token' }, { installments: 13 },
      { customer: [input.customer] }, { items: [[input.items[0]]] }, { delivery: null },
      { cardToken: ' ' }, { totalAmountCents: 1 },
    ];
    for (const extra of malformed) {
      const response = await api().post(checkoutRoute).set('Idempotency-Key', randomUUID()).send({ ...input, ...extra }).expect(400);
      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(response.text).not.toContain('not-a-token');
    }
    expect(gateway.createCardTransaction).not.toHaveBeenCalled();
    expect(await prisma.customer.count({ where: { email: input.customer.email } })).toBe(0);
  });

  it('returns 409 on aggregate quantity above live stock before calling the gateway', async () => {
    const split = Math.ceil(startingStock / 2);
    input.items = [{ productId, quantity: split }, { productId, quantity: startingStock - split + 1 }];
    const response = await submit().expect(409);
    expect(response.body.code).toBe('INSUFFICIENT_STOCK');
    expect(response.body.details).toEqual({ productId });
    expect(gateway.createCardTransaction).not.toHaveBeenCalled();
    expect(await prisma.customer.count({ where: { email: input.customer.email } })).toBe(0);
    expect(await stock()).toBe(startingStock);
  });

  it('returns HTTP 201 for approved checkout and deducts exact stock', async () => {
    const response = await submit();
    expect(response.status).toBe(201);
    const result = checkoutResultSchema.parse(response.body);
    const subtotalCents = 3 * priceCents;
    const totalAmountCents = calculateOrderTotalCents(subtotalCents);
    expect(result).toMatchObject({
      status: 'APPROVED', delivery: { status: 'CONFIRMED' }, currency: 'COP', gatewayTransactionId: gatewayId,
      subtotalCents, totalAmountCents, baseFeeCents: BASE_FEE_CENTS, shippingFeeCents: calculateShippingCents(subtotalCents),
      items: [{ productId, quantity: 3, unitPriceCents: priceCents, lineTotalCents: subtotalCents }],
    });
    expect(submitted).toMatchObject({ amountInCents: totalAmountCents, reference: result.reference,
      integritySignature: createHash('sha256').update(`${result.reference}${totalAmountCents}COP${integrity}`).digest('hex') });
    expect(await stock()).toBe(startingStock - 3);
    for (const value of [input.cardToken, input.acceptanceToken, input.acceptPersonalAuth, integrity]) {
      expect(response.text).not.toContain(value);
    }
  });

  it('returns HTTP 201 for declined checkout without changing stock', async () => {
    nextStatus = 'DECLINED';
    const response = await submit().expect(201);
    expect(response.body).toMatchObject({ status: 'DECLINED', delivery: { status: 'CANCELLED' } });
    expect(await stock()).toBe(startingStock);
  });

  it('reconciles pending transactions by ID and returns 404 for unknown or malformed IDs', async () => {
    const pending = await placePending();
    nextStatus = 'APPROVED';
    const response = await api().get(txnRoute(pending.transactionId)).expect(200);
    expect(response.body).toMatchObject({ status: 'APPROVED', delivery: { status: 'CONFIRMED' } });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(gateway.getTransactionStatus).toHaveBeenCalledTimes(3);
    expect(await stock()).toBe(startingStock - 3);
    await api().get(txnRoute(pending.transactionId)).expect(200);
    expect(gateway.getTransactionStatus).toHaveBeenCalledTimes(3);
    for (const id of [randomUUID(), 'not-a-uuid']) {
      const missing = await api().get(txnRoute(id)).expect(404);
      expect(missing.body.code).toBe('TRANSACTION_NOT_FOUND');
    }
  });

  it('rejects forged events and settles concurrent duplicate signed webhooks at most once', async () => {
    const pending = await placePending();
    const payload = transactionEvent(pending);
    const rejected = await api().post(eventsRoute).set('x-event-checksum', '0'.repeat(64)).send(payload).expect(401);
    expect(rejected.body.code).toBe('INVALID_WEBHOOK_SIGNATURE');
    expect(await stock()).toBe(startingStock);
    const deliveries = await Promise.all(Array.from({ length: 2 }, () => api().post(eventsRoute)
      .set('x-event-checksum', payload.signature.checksum).send(payload).expect(200)));
    for (const { body } of deliveries) {
      expect(body).toEqual({ received: true, processed: true, transactionId: pending.transactionId, status: 'APPROVED' });
    }
    expect(await stock()).toBe(startingStock - 3);
    const stored = await api().get(txnRoute(pending.transactionId)).expect(200);
    expect(stored.body).toMatchObject({ status: 'APPROVED', delivery: { status: 'CONFIRMED' } });
  });

  it('does not rebind an attached gateway identity or settle mismatched evidence', async () => {
    const pending = await placePending();
    const repo = app.get<TransactionRepositoryPort>(TRANSACTION_REPOSITORY_PORT);
    await expect(repo.attachGatewayTransactionId(pending.transactionId, randomUUID())).rejects.toMatchObject({ code: 'PAYMENT_GATEWAY_UNAVAILABLE' });
    const wrongAmount = transactionEvent({ ...pending, totalAmountCents: pending.totalAmountCents + 1 });
    const ignored = await api().post(eventsRoute).send(wrongAmount).expect(200);
    expect(ignored.body).toEqual({ received: true, processed: false });
    gateway.getTransactionStatus.mockResolvedValueOnce({ ...gatewayResponse(submitted!, 'APPROVED'), reference: 'other-reference' });
    await api().get(txnRoute(pending.transactionId)).expect(502);
    const stored = await prisma.transaction.findUniqueOrThrow({ where: { id: pending.transactionId } });
    expect(stored).toMatchObject({ gatewayTransactionId: gatewayId, status: 'PENDING' });
    expect(await stock()).toBe(startingStock);
  });

  it('rejects absent, duplicate, comma-joined, and malformed Idempotency-Key headers with 400 and zero writes', async () => {
    const missing = await api().post(checkoutRoute).send(input).expect(400);
    expect(missing.body.code).toBe('VALIDATION_ERROR');

    const badValues = [
      'not-a-uuid-secret',
      '550e8400-e29b-11d4-a716-446655440000', // UUIDv1, not v4
      `${randomUUID()}, ${randomUUID()}`,
    ];
    for (const bad of badValues) {
      const res = await api().post(checkoutRoute).set('Idempotency-Key', bad).send(input).expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(res.text).not.toContain(bad);
    }

    // Wire-level duplicate Idempotency-Key headers (two separate header lines).
    const keyA = randomUUID();
    const keyB = randomUUID();
    const url = new URL(checkoutRoute, await app.getUrl());
    const dupResponse = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const payload = JSON.stringify(input);
      const req = httpRequest(
        {
          hostname: url.hostname,
          port: url.port,
          path: url.pathname,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': String(Buffer.byteLength(payload)),
            'Idempotency-Key': [keyA, keyB],
          },
        },
        (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
        },
      );
      req.on('error', reject);
      req.end(payload);
    });
    expect(dupResponse.status).toBe(400);
    expect(JSON.parse(dupResponse.body).code).toBe('VALIDATION_ERROR');
    expect(dupResponse.body).not.toContain(keyA);
    expect(dupResponse.body).not.toContain(keyB);

    expect(gateway.createCardTransaction).not.toHaveBeenCalled();
    expect(await prisma.customer.count({ where: { email: input.customer.email } })).toBe(0);
    expect(await stock()).toBe(startingStock);
  });

  it('replays concurrent and late matching requests with one gateway write, even after stock drops to zero, and rejects conflicts with 409', async () => {
    const attemptKey = randomUUID();
    let releaseGateway!: () => void;
    const gatewayEntered = new Promise<void>((resolve) => {
      gateway.createCardTransaction.mockImplementationOnce(async (details) => {
        submitted = details;
        resolve();
        await new Promise<void>((done) => { releaseGateway = done; });
        return gatewayResponse(details, 'APPROVED');
      });
    });

    // Launch request 1 (start the supertest thenable immediately) and wait until it enters gateway create.
    const req1Promise = Promise.resolve(
      api().post(checkoutRoute).set('Idempotency-Key', attemptKey).send(input).expect(201),
    );
    await gatewayEntered;

    // Launch overlapping request 2 with uppercase key and equivalent aggregated/reordered body.
    const equivalentBody = {
      acceptPersonalAuth: input.acceptPersonalAuth,
      acceptanceToken: input.acceptanceToken,
      installments: input.installments,
      cardToken: input.cardToken,
      delivery: { department: input.delivery.department, city: input.delivery.city, address: input.delivery.address },
      customer: { phone: input.customer.phone, email: input.customer.email, fullName: input.customer.fullName },
      items: [{ productId: productId.toUpperCase(), quantity: 3 }],
    };
    const req2 = await api().post(checkoutRoute).set('Idempotency-Key', attemptKey.toUpperCase()).send(equivalentBody).expect(201);
    releaseGateway();
    const req1 = await req1Promise;

    const firstResult = checkoutResultSchema.parse(req1.body);
    const secondResult = checkoutResultSchema.parse(req2.body);
    expect(secondResult.transactionId).toBe(firstResult.transactionId);
    expect(secondResult.reference).toBe(firstResult.reference);
    expect(firstResult.status).toBe('APPROVED');
    expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);
    expect(await stock()).toBe(startingStock - 3);
    expect(await prisma.transaction.count({ where: { customer: { email: input.customer.email } } })).toBe(1);
    expect(await prisma.customer.count({ where: { email: input.customer.email } })).toBe(1);
    expect(await prisma.delivery.count({ where: { customer: { email: input.customer.email } } })).toBe(1);

    // Verify stored attempt metadata never contains raw key, tokens, or integrity secret.
    const storedRow = await prisma.transaction.findUniqueOrThrow({ where: { id: firstResult.transactionId } });
    expect(storedRow.attemptKeyDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(storedRow.requestFingerprint).toMatch(/^v1:[0-9a-f]{64}$/);
    for (const secret of [attemptKey, input.cardToken, input.acceptanceToken, input.acceptPersonalAuth, integrity]) {
      expect(storedRow.attemptKeyDigest).not.toContain(secret);
      expect(storedRow.requestFingerprint).not.toContain(secret);
      expect(req1.text).not.toContain(secret);
      expect(req2.text).not.toContain(secret);
    }
    expect(req1.text).not.toContain('attemptKeyDigest');
    expect(req1.text).not.toContain('requestFingerprint');

    // Drop live stock to 0 and mutate catalog price; late matching replay must still return the original order.
    const originalPrice = priceCents;
    await prisma.product.update({ where: { id: productId }, data: { stock: 0, priceCents: originalPrice + 50_000 } });
    try {
      const lateReplay = await api().post(checkoutRoute).set('Idempotency-Key', attemptKey).send(equivalentBody).expect(201);
      expect(lateReplay.headers['cache-control']).toBe('no-store');
      expect(lateReplay.body.transactionId).toBe(firstResult.transactionId);
      expect(lateReplay.body.status).toBe('APPROVED');
      expect(lateReplay.body.totalAmountCents).toBe(firstResult.totalAmountCents);
      expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);

      // Conflicting replays with any altered field must return 409 IDEMPOTENCY_CONFLICT without disclosure.
      const conflicts = [
        { ...input, items: [{ productId, quantity: 1 }] },
        { ...input, customer: { ...input.customer, fullName: 'Other Buyer' } },
        { ...input, delivery: { ...input.delivery, address: 'Carrera 7' } },
        { ...input, installments: 6 },
        { ...input, cardToken: 'other-card-token' },
        { ...input, acceptanceToken: 'other-acceptance-token' },
        { ...input, acceptPersonalAuth: 'other-privacy-token' },
      ];
      for (const altered of conflicts) {
        const conflict = await api().post(checkoutRoute).set('Idempotency-Key', attemptKey).send(altered).expect(409);
        expect(conflict.headers['cache-control']).toBe('no-store');
        expect(conflict.body.code).toBe('IDEMPOTENCY_CONFLICT');
        expect(conflict.body.details).toBeUndefined();
        for (const sensitive of [firstResult.transactionId, firstResult.reference, attemptKey, input.cardToken, input.acceptanceToken, input.acceptPersonalAuth]) {
          expect(conflict.text).not.toContain(sensitive);
        }
      }
      expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);
    } finally {
      // Restore stock and price so afterEach's deduction revert restores startingStock cleanly.
      await prisma.product.update({ where: { id: productId }, data: { stock: startingStock - 3, priceCents: originalPrice } });
    }
  });
});

describe('Checkout recovery with real gateway adapter and PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let gatewayBaseUrl: string;
  let productId: string;
  let customerEmail: string;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;
  const oldEnv = new Map<string, string | undefined>();
  const suiteEnv = {
    PAYMENT_GATEWAY_URL: 'https://gateway.example.test/v1',
    PAYMENT_PUBLIC_KEY: 'fixture-pub-key',
    PAYMENT_PRIVATE_KEY: 'fixture-priv-key',
    PAYMENT_INTEGRITY_SECRET: integrity,
    PAYMENT_EVENTS_SECRET: events,
    PAYMENT_POLL_BASE_DELAY_MS: '1',
    PAYMENT_POLL_MAX_DELAY_MS: '5',
    PAYMENT_POLL_MAX_ATTEMPTS: '2',
  };

  beforeAll(async () => {
    for (const [key, value] of Object.entries(suiteEnv)) {
      oldEnv.set(key, process.env[key]);
      process.env[key] = value;
    }
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(
      new Error('Unexpected outbound request in checkout recovery suite'),
    );
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/main');
    const dbUrl = URL.parse(process.env.DATABASE_URL ?? '');
    if (!dbUrl || !['localhost', '127.0.0.1', '[::1]'].includes(dbUrl.hostname) ||
        dbUrl.searchParams.has('host') || dbUrl.searchParams.has('hostaddr')) {
      throw new Error('Checkout recovery e2e requires a local PostgreSQL test database');
    }
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    gatewayBaseUrl = app.get(ConfigService).get<string>('PAYMENT_GATEWAY_URL')!.trim().replace(/\/+$/, '');
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    fetchSpy.mockRejectedValue(new Error('Unexpected outbound request in checkout recovery suite'));
    customerEmail = `recovery-${randomUUID()}@example.test`;
    const suffix = randomUUID().slice(0, 8);
    const created = await prisma.product.create({
      data: {
        name: `Suite Recovery Product ${suffix}`,
        slug: `suite-recovery-${suffix}`,
        description: 'Isolated recovery fixture product',
        category: 'Infusiones',
        priceCents: 2_500_000,
        stock: 10,
        imageUrl: 'https://example.test/product.jpg',
        activeIngredients: 'Manzanilla',
        dosage: '1 taza diaria',
        presentation: 'Frasco 100g',
        batchNumber: `RV-SUITE-${suffix}`,
      },
      select: { id: true },
    });
    productId = created.id;
  });

  afterEach(async () => {
    if (prisma) {
      await prisma.$transaction(async (tx) => {
        const customers = await tx.customer.findMany({ where: { email: customerEmail }, select: { id: true } });
        const owned = { customerId: { in: customers.map(({ id }) => id) } };
        await tx.paymentReconciliationCase.deleteMany({ where: { transaction: owned } });
        await tx.transaction.deleteMany({ where: owned });
        await tx.delivery.deleteMany({ where: owned });
        await tx.customer.deleteMany({ where: { email: customerEmail } });
        if (productId) {
          await tx.product.deleteMany({ where: { id: productId } });
        }
      });
    }
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      fetchSpy?.mockRestore();
      for (const [key, value] of oldEnv) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  const api = () => request(app.getHttpServer());
  const checkoutPayload = (): CreateCheckoutRequestDto => ({
    items: [{ productId, quantity: 2 }],
    customer: { fullName: 'Recovery Buyer', email: customerEmail, phone: '3001234567' },
    delivery: { address: 'Calle 100 #10-20', city: 'Bogotá', department: 'Bogotá' },
    cardToken: 'fixture-card-token',
    installments: 1,
    acceptanceToken: acceptance.acceptanceToken,
    acceptPersonalAuth: acceptance.personalDataAuthToken,
  });

  it('recovers the persisted checkout after a bare 503 and replays the same attempt without a second gateway write', async () => {
    const attemptKey = randomUUID();
    fetchSpy.mockResolvedValueOnce(new Response('raw upstream overload body', { status: 503 }));

    const response = await api().post(checkoutRoute).set('Idempotency-Key', attemptKey).send(checkoutPayload()).expect(201);
    const result = checkoutResultSchema.parse(response.body);

    expect(result).toMatchObject({
      status: 'PENDING',
      gatewayTransactionId: null,
      statusMessage: 'PAYMENT_CONFIRMATION_PENDING',
      delivery: { status: 'PENDING' },
    });
    expect(response.text).not.toContain('raw upstream overload body');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(`${gatewayBaseUrl}/transactions`);
    expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', redirect: 'manual' });

    // Simulate lost original response: client retries the exact same key and payload.
    const retryResponse = await api().post(checkoutRoute).set('Idempotency-Key', attemptKey).send(checkoutPayload()).expect(201);
    expect(retryResponse.body).toMatchObject({
      transactionId: result.transactionId,
      reference: result.reference,
      status: 'PENDING',
      gatewayTransactionId: null,
      statusMessage: 'PAYMENT_CONFIRMATION_PENDING',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const statusResponse = await api().get(txnRoute(result.transactionId)).expect(200);
    expect(statusResponse.body).toMatchObject({
      transactionId: result.transactionId,
      status: 'PENDING',
      gatewayTransactionId: null,
      statusMessage: 'PAYMENT_CONFIRMATION_PENDING',
      delivery: { status: 'PENDING' },
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(product.stock).toBe(10);
    expect(await prisma.transaction.count({ where: { id: result.transactionId } })).toBe(1);
    expect(await prisma.delivery.count({ where: { customer: { email: customerEmail } } })).toBe(1);
  });

  it('rejects conflicting evidence before binding and settles a corroborated late approval and racing duplicates once', async () => {
    fetchSpy.mockRejectedValueOnce(new DOMException('request timed out', 'TimeoutError'));

    const createResponse = await api().post(checkoutRoute).set('Idempotency-Key', randomUUID()).send(checkoutPayload()).expect(201);
    const pending = checkoutResultSchema.parse(createResponse.body);
    expect(pending).toMatchObject({
      status: 'PENDING',
      gatewayTransactionId: null,
      statusMessage: 'GATEWAY_TIMEOUT',
      delivery: { status: 'PENDING' },
    });

    const lateGatewayId = `gw-late-${randomUUID()}`;
    const validEvent = transactionEvent({
      reference: pending.reference,
      totalAmountCents: pending.totalAmountCents,
      gatewayTransactionId: lateGatewayId,
    });

    // 1. Forged signature rejected with 401 before lookup.
    await api().post(eventsRoute).set('x-event-checksum', '0'.repeat(64)).send(validEvent).expect(401);

    // 2. Valid signature with altered unsigned fields (currency, reference) and mismatched signed amount.
    const alteredCurrency = structuredClone(validEvent);
    alteredCurrency.data.transaction.currency = 'USD';
    expect((await api().post(eventsRoute).set('x-event-checksum', alteredCurrency.signature.checksum).send(alteredCurrency).expect(200)).body)
      .toEqual({ received: true, processed: false });

    const alteredReference = structuredClone(validEvent);
    alteredReference.data.transaction.reference = 'RV-TX-UNRELATED';
    expect((await api().post(eventsRoute).set('x-event-checksum', alteredReference.signature.checksum).send(alteredReference).expect(200)).body)
      .toEqual({ received: true, processed: false });

    const mismatchedAmount = transactionEvent({
      reference: pending.reference,
      totalAmountCents: pending.totalAmountCents + 100,
      gatewayTransactionId: lateGatewayId,
    });
    expect((await api().post(eventsRoute).set('x-event-checksum', mismatchedAmount.signature.checksum).send(mismatchedAmount).expect(200)).body)
      .toEqual({ received: true, processed: false });

    // 3. Valid event where authenticated gateway GET disagrees on each individual field.
    const baseGatewayBody = {
      id: lateGatewayId,
      reference: pending.reference,
      amount_in_cents: pending.totalAmountCents,
      currency: 'COP',
      status: 'APPROVED',
    };
    const gatewayMismatches = [
      { id: 'gw-other-id' },
      { reference: 'RV-TX-OTHER' },
      { amount_in_cents: pending.totalAmountCents + 1 },
      { currency: 'USD' },
      { status: 'DECLINED' },
    ];
    for (const mismatch of gatewayMismatches) {
      fetchSpy.mockResolvedValueOnce(Response.json({ data: { ...baseGatewayBody, ...mismatch } }));
      const ignored = await api().post(eventsRoute)
        .set('x-event-checksum', validEvent.signature.checksum)
        .send(validEvent)
        .expect(200);
      expect(ignored.body).toEqual({ received: true, processed: false });
    }

    const stillPending = await prisma.transaction.findUniqueOrThrow({ where: { id: pending.transactionId } });
    expect(stillPending).toMatchObject({ status: 'PENDING', gatewayTransactionId: null, statusMessage: 'GATEWAY_TIMEOUT' });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock).toBe(10);

    // 4. Corroborated late approval with racing duplicate deliveries settles exactly once.
    fetchSpy.mockImplementation(async (url, init) => {
      if (url === `${gatewayBaseUrl}/transactions/${encodeURIComponent(lateGatewayId)}` && init?.method === 'GET') {
        return Response.json({ data: baseGatewayBody });
      }
      throw new Error(`Unexpected outbound call: ${String(init?.method)} ${String(url)}`);
    });

    const deliveries = await Promise.all(
      Array.from({ length: 2 }, () =>
        api().post(eventsRoute)
          .set('x-event-checksum', validEvent.signature.checksum)
          .send(validEvent)
          .expect(200),
      ),
    );
    for (const { body } of deliveries) {
      expect(body).toEqual({
        received: true,
        processed: true,
        transactionId: pending.transactionId,
        status: 'APPROVED',
      });
    }

    const settled = await api().get(txnRoute(pending.transactionId)).expect(200);
    expect(settled.body).toMatchObject({
      transactionId: pending.transactionId,
      gatewayTransactionId: lateGatewayId,
      status: 'APPROVED',
      delivery: { status: 'CONFIRMED' },
    });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock).toBe(8);
    const postCalls = fetchSpy.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(postCalls).toHaveLength(1);
  });

  it('returns 409 with compensationStatus on paid stock exhaustion, replays persisted ERROR/CANCELLED, ignores duplicate webhooks, and exposes safe operator lookup', async () => {
    await prisma.product.update({ where: { id: productId }, data: { stock: 2 } });
    const attemptKey = randomUUID();
    const paidGatewayId = `gw-exhausted-${randomUUID()}`;
    let submittedReference = '';
    let submittedAmount = 0;

    fetchSpy.mockImplementationOnce(async (url, init) => {
      expect(url).toBe(`${gatewayBaseUrl}/transactions`);
      expect(init?.method).toBe('POST');
      const body = JSON.parse(String(init?.body)) as { reference: string; amount_in_cents: number; currency: string };
      submittedReference = body.reference;
      submittedAmount = body.amount_in_cents;
      // Simulate a concurrent buyer consuming 1 of the 2 remaining units while gateway create is in flight.
      await prisma.product.update({ where: { id: productId }, data: { stock: { decrement: 1 } } });
      return Response.json({
        data: {
          id: paidGatewayId,
          reference: body.reference,
          amount_in_cents: body.amount_in_cents,
          currency: body.currency,
          status: 'APPROVED',
        },
      });
    });

    const initial = await api()
      .post(checkoutRoute)
      .set('Idempotency-Key', attemptKey)
      .send(checkoutPayload())
      .expect(409);

    expect(initial.headers['cache-control']).toBe('no-store');
    expect(initial.body).toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      details: {
        productId,
        compensationStatus: 'COMPENSATION_PENDING',
      },
    });
    const transactionId = initial.body.details?.transactionId as string;
    expect(transactionId).toMatch(/^[0-9a-f-]{36}$/i);
    for (const secret of [attemptKey, 'fixture-card-token', acceptance.acceptanceToken, acceptance.personalDataAuthToken, integrity, customerEmail]) {
      expect(initial.text).not.toContain(secret);
    }

    // Stock remains 1 (not decremented by the loser), 1 reconciliation case exists, 1 gateway POST made.
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock).toBe(1);
    expect(await prisma.paymentReconciliationCase.count({ where: { transactionId } })).toBe(1);
    expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);

    // Status GET returns persisted ERROR/CANCELLED with explicit compensation-pending statusMessage.
    const statusGet = await api().get(txnRoute(transactionId)).expect(200);
    expect(statusGet.body).toMatchObject({
      transactionId,
      reference: submittedReference,
      gatewayTransactionId: paidGatewayId,
      status: 'ERROR',
      delivery: { status: 'CANCELLED' },
    });
    expect(statusGet.body.statusMessage).toContain('COMPENSATION_PENDING');

    // Same-key same-payload POST replay returns persisted ERROR/CANCELLED without a second charge or case.
    const replay = await api()
      .post(checkoutRoute)
      .set('Idempotency-Key', attemptKey)
      .send(checkoutPayload())
      .expect(201);
    expect(replay.body).toMatchObject({
      transactionId,
      reference: submittedReference,
      gatewayTransactionId: paidGatewayId,
      status: 'ERROR',
      delivery: { status: 'CANCELLED' },
    });
    expect(replay.body.statusMessage).toContain('COMPENSATION_PENDING');
    expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
    expect(await prisma.paymentReconciliationCase.count({ where: { transactionId } })).toBe(1);

    // Duplicate signed webhook deliveries for the same approved payment do not create another case or change stock.
    const webhookPayload = transactionEvent({
      reference: submittedReference,
      totalAmountCents: submittedAmount,
      gatewayTransactionId: paidGatewayId,
    });
    const webhookDeliveries = await Promise.all(
      Array.from({ length: 2 }, () =>
        api()
          .post(eventsRoute)
          .set('x-event-checksum', webhookPayload.signature.checksum)
          .send(webhookPayload)
          .expect(200),
      ),
    );
    for (const { body } of webhookDeliveries) {
      expect(body).toEqual({
        received: true,
        processed: true,
        transactionId,
        status: 'ERROR',
      });
    }
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stock).toBe(1);
    expect(await prisma.paymentReconciliationCase.count({ where: { transactionId } })).toBe(1);
    expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);

    // Executable least-privilege read-only operator query returns only allowlisted columns (no PII or secrets).
    const operatorRows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT
        c.status AS case_status,
        c.reason,
        c.created_at AS case_created_at,
        c.transaction_id,
        t.reference,
        t.gateway_transaction_id,
        t.total_amount_cents,
        t.currency,
        c.exhausted_product_id
      FROM payment_reconciliation_cases c
      INNER JOIN transactions t ON t.id = c.transaction_id
      WHERE c.status = 'COMPENSATION_PENDING'
        AND c.transaction_id = ${transactionId}::uuid
      ORDER BY c.created_at ASC
    `;
    expect(operatorRows).toHaveLength(1);
    const row = operatorRows[0]!;
    expect(Object.keys(row).sort()).toEqual([
      'case_created_at',
      'case_status',
      'currency',
      'exhausted_product_id',
      'gateway_transaction_id',
      'reason',
      'reference',
      'total_amount_cents',
      'transaction_id',
    ]);
    expect(row).toMatchObject({
      case_status: 'COMPENSATION_PENDING',
      reason: 'PAID_STOCK_EXHAUSTED',
      transaction_id: transactionId,
      reference: submittedReference,
      gateway_transaction_id: paidGatewayId,
      total_amount_cents: submittedAmount,
      currency: 'COP',
      exhausted_product_id: productId,
    });
    const serializedRow = JSON.stringify(row);
    for (const forbidden of [customerEmail, 'Recovery Buyer', '3001234567', attemptKey, 'fixture-card-token']) {
      expect(serializedRow).not.toContain(forbidden);
    }
  });
});
