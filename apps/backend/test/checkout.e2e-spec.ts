import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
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
  const submit = () => api().post(checkoutRoute).send(input);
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
      const response = await api().post(checkoutRoute).send({ ...input, ...extra }).expect(400);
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
});
