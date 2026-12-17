import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  BASE_FEE_CENTS, calculateOrderTotalCents, calculateShippingCents, checkoutResultSchema,
  type CreateCheckoutRequestDto,
} from '@raiz-viva/shared';
import { parse } from 'dotenv';
import { Pool } from 'pg';
import request from 'supertest';
import { SettleTransactionUseCase } from '../src/application/checkout/settle-transaction.use-case';
import { PAYMENT_GATEWAY_PORT, type CreateGatewayCardTransactionInput, type PaymentGatewayPort } from '../src/domain/ports/payment-gateway.port';
import { TRANSACTION_REPOSITORY_PORT } from '../src/domain/ports/transaction.repository.port';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/infrastructure/persistence/prisma.service';
import { PrismaTransactionRepository } from '../src/infrastructure/persistence/repositories/prisma-transaction.repository';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

// Count all sessions blocked by this test's row lock, including indirect waiters.
async function waitForContenders(gate: Prisma.TransactionClient, expected: number) {
  const deadline = Date.now() + 3_000;
  let count: number;
  do {
    [{ count }] = await gate.$queryRaw<[{ count: number }]>`
      WITH RECURSIVE wait_edges AS (
        SELECT DISTINCT pid, unnest(pg_blocking_pids(pid)) AS blocker
        FROM pg_locks WHERE NOT granted AND pid IS NOT NULL
      ), blocked(pid) AS (
        SELECT pid FROM wait_edges WHERE blocker = pg_backend_pid()
        UNION
        SELECT w.pid FROM wait_edges w JOIN blocked b ON w.blocker = b.pid
      )
      SELECT count(*)::int AS count FROM blocked
    `;
    if (count === expected) return;
    await delay(10);
  } while (Date.now() < deadline);
  throw new Error(`Expected ${expected} settlement lock waiter(s); observed ${count}`);
}

function expectStockConflict(result: Awaited<ReturnType<SettleTransactionUseCase['execute']>>, transactionId: string, productId: string) {
  expect(result).toMatchObject({
    ok: false,
    error: { code: 'INSUFFICIENT_STOCK', httpStatus: 409, details: { transactionId, productId } },
  });
}

describe('Inventory settlement with PostgreSQL', () => {
  let pool: Pool | undefined;
  let db: PrismaClient;
  let repo: PrismaTransactionRepository;
  let settle: SettleTransactionUseCase;
  const schema = `settlement_${randomUUID().replaceAll('-', '')}`;
  let ownsSchema = false;
  const priceCents = 10_000;

  beforeAll(async () => {
    const originalUrl = process.env.DATABASE_URL;
    const configuredUrl = originalUrl ?? parse(readFileSync('.env')).DATABASE_URL;
    const url = URL.parse(configuredUrl ?? '');
    if (!url || !['postgresql:', 'postgres:'].includes(url.protocol) ||
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        url.searchParams.has('host') || url.searchParams.has('hostaddr')) {
      throw new Error('Settlement integration tests require a local PostgreSQL test database');
    }
    // Keep fixtures invisible to catalog tests in parallel Jest workers.
    const migrationsDir = join(__dirname, '../prisma/migrations');
    const migrations = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .map((name) => readFileSync(join(migrationsDir, name, 'migration.sql'), 'utf8'));
    pool = new Pool({ connectionString: configuredUrl, options: `-c search_path=${schema}` });
    // One PostgreSQL batch: a failed migration also rolls back schema creation.
    await pool.query(`CREATE SCHEMA "${schema}";\n${migrations.join('\n')}`);
    ownsSchema = true;
    db = new PrismaClient({ adapter: new PrismaPg(pool, { schema }) });
    const module = await Test.createTestingModule({
      providers: [
        { provide: PrismaService, useValue: db },
        { provide: TRANSACTION_REPOSITORY_PORT, useClass: PrismaTransactionRepository },
        SettleTransactionUseCase,
      ],
    }).compile();
    repo = module.get(TRANSACTION_REPOSITORY_PORT);
    settle = module.get(SettleTransactionUseCase);
  }, 15_000);

  afterAll(async () => {
    try {
      await db?.$disconnect();
    } finally {
      try {
        // Delete only the namespace created by this suite, even after assertions fail.
        if (ownsSchema) await pool?.query(`DROP SCHEMA "${schema}" CASCADE`);
      } finally {
        await pool?.end();
      }
    }
  });

  async function createProduct(stock: number, id = randomUUID()) {
    return db.product.create({
      data: {
        id, stock, priceCents, slug: `settlement-${id}`, name: 'Test product',
        description: 'Inventory settlement fixture', category: 'test', certifications: [],
        activeIngredients: 'Test ingredient', dosage: 'One unit', batchNumber: id,
        presentation: 'Unit', imageUrl: 'https://example.test/product.png',
      },
    });
  }

  async function placeOrder(...ids: string[]) {
    const key = randomUUID();
    const email = `settlement-${key}@example.test`;
    const subtotalCents = ids.length * priceCents;
    const order = await repo.createPending({
      reference: `test-order-${key}`, currency: 'COP', subtotalCents, baseFeeCents: BASE_FEE_CENTS,
      shippingFeeCents: calculateShippingCents(subtotalCents), totalAmountCents: calculateOrderTotalCents(subtotalCents),
      customer: { email, fullName: 'Test buyer', phone: '3001234567' },
      delivery: { address: 'Test address', city: 'Bogotá', department: 'Bogotá' },
      items: ids.map((productId) => ({ productId, quantity: 1, unitPriceCents: priceCents })),
    });
    expect(order).toMatchObject({ status: 'PENDING', delivery: { status: 'PENDING' } });
    return order.transactionId;
  }

  async function placeBoundOrder(...ids: string[]) {
    const transactionId = await placeOrder(...ids);
    const gatewayTransactionId = `gw-tx-${randomUUID()}`;
    const bound = await repo.attachGatewayTransactionId(transactionId, gatewayTransactionId);
    expect(bound.gatewayTransactionId).toBe(gatewayTransactionId);
    return { transactionId, gatewayTransactionId };
  }

  const persisted = (id: string) =>
    db.transaction.findUniqueOrThrow({
      where: { id },
      include: { delivery: true, reconciliationCase: true },
    });
  const stock = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id } })).stock;
  const approve = (transactionId: string) => settle.execute({ transactionId, status: 'APPROVED' });

  async function approveAgainstLockedStock(
    productId: string,
    orders: string[],
    exhaust?: { earlierId: string },
  ) {
    const pending: ReturnType<typeof approve>[] = [];
    try {
      await db.$transaction(async (gate) => {
        if (exhaust) {
          // Until this commits, settlement sees the old stock and waits on the update.
          await gate.product.update({ where: { id: productId }, data: { stock: { decrement: 1 } } });
        } else {
          await gate.$queryRaw`SELECT id FROM products WHERE id = ${productId}::uuid FOR NO KEY UPDATE`;
        }
        pending.push(...orders.map(approve));
        await waitForContenders(gate, orders.length);
        if (exhaust) {
          // The earlier row must already be locked by the decrement, or this
          // fixture would only test exhaustion, not partial-write rollback.
          const unlocked = await gate.$queryRaw`
            SELECT id FROM products WHERE id = ${exhaust.earlierId}::uuid FOR NO KEY UPDATE SKIP LOCKED
          `;
          expect(unlocked).toEqual([]);
        }
      }, { timeout: 8_000 });
      return await Promise.all(pending);
    } finally {
      // If an assertion or the lock gate fails, drain the writers before fixture cleanup.
      await Promise.allSettled(pending);
    }
  }

  it('settles two paid HTTP checkouts for the last unit as one approval and one compensation conflict', async () => {
    const product = await createProduct(1);
    const buyers = Array.from({ length: 2 }, () => ({
      email: `checkout-${randomUUID()}@example.test`,
      key: randomUUID(),
      gatewayId: randomUUID(),
    }));
    const arrivals = new Map<string, CreateGatewayCardTransactionInput>();
    const bothAtGateway = deferred<void>();
    const releaseApproval = deferred<boolean>();
    const gateway = {
      getAcceptanceTokens: jest.fn(async () => { throw new Error('Unexpected acceptance lookup'); }),
      getTransactionStatus: jest.fn(async () => { throw new Error('Unexpected payment polling'); }),
      createCardTransaction: jest.fn(async (input: CreateGatewayCardTransactionInput) => {
        const buyer = buyers.find(({ email }) => email === input.customerEmail);
        if (!buyer || arrivals.has(buyer.email)) throw new Error('Unexpected or duplicate payment');
        arrivals.set(buyer.email, input);
        if (arrivals.size === buyers.length) bothAtGateway.resolve();
        if (!await releaseApproval.promise) throw new Error('Payment barrier cancelled');
        return {
          gatewayTransactionId: buyer.gatewayId,
          reference: input.reference,
          amountInCents: input.amountInCents,
          currency: input.currency,
          status: 'APPROVED' as const,
        };
      }),
    } satisfies PaymentGatewayPort;
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/main');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService).useValue(new ConfigService({ PAYMENT_INTEGRITY_SECRET: 'fixture-integrity' }))
      .overrideProvider(PrismaService).useValue(db)
      .overrideProvider(PAYMENT_GATEWAY_PORT).useValue(gateway)
      .compile();
    const app = module.createNestApplication();
    const arrivalTimeout = new AbortController();
    const requests: Promise<request.Response>[] = [];

    try {
      configureApp(app);
      await app.listen(0, '127.0.0.1');
      for (const { email, key } of buyers) {
        const payload: CreateCheckoutRequestDto = {
          items: [{ productId: product.id, quantity: 1 }],
          customer: { fullName: 'Test buyer', email, phone: '3001234567' },
          delivery: { address: 'Calle 100', city: 'Bogotá', department: 'Bogotá' },
          cardToken: 'fixture-card', installments: 1,
          acceptanceToken: 'fixture-terms', acceptPersonalAuth: 'fixture-privacy',
        };
        requests.push(request(app.getHttpServer()).post('/api/v1/checkout')
          .set('Idempotency-Key', key).send(payload).then((response) => response));
      }

      await Promise.race([
        bothAtGateway.promise,
        Promise.race(requests).then(({ status }) => {
          throw new Error(`Checkout returned HTTP ${status} before both buyers reached payment`);
        }),
        delay(5_000, undefined, { signal: arrivalTimeout.signal }).then(() => {
          throw new Error(`Expected two buyers at payment; observed ${arrivals.size}`);
        }),
      ]);
      arrivalTimeout.abort();

      const pending = await db.transaction.findMany({
        where: { items: { some: { productId: product.id } } },
        include: { customer: true, delivery: true },
      });
      expect(pending).toHaveLength(2);
      for (const order of pending) {
        expect(order.reference).toBe(arrivals.get(order.customer.email)?.reference);
        expect(order).toMatchObject({ status: 'PENDING', gatewayTransactionId: null, delivery: { status: 'PENDING' } });
      }
      expect(await stock(product.id)).toBe(1);

      // Release both approvals under the same stock-row lock. Commit only after
      // PostgreSQL confirms that both real HTTP handlers are waiting to settle.
      await db.$transaction(async (gate) => {
        await gate.$queryRaw`SELECT id FROM products WHERE id = ${product.id}::uuid FOR NO KEY UPDATE`;
        releaseApproval.resolve(true);
        await waitForContenders(gate, 2);
      }, { timeout: 8_000 });

      const responses = await Promise.all(requests);
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(gateway.createCardTransaction).toHaveBeenCalledTimes(2);
      expect(gateway.getTransactionStatus).not.toHaveBeenCalled();
      for (const [index, response] of responses.entries()) {
        const { email, gatewayId } = buyers[index]!;
        const order = pending.find(({ customer }) => customer.email === email)!;
        const stored = await persisted(order.id);
        expect(stored.gatewayTransactionId).toBe(gatewayId);
        if (response.status === 201) {
          expect(checkoutResultSchema.parse(response.body)).toMatchObject({
            transactionId: order.id, gatewayTransactionId: gatewayId,
            status: 'APPROVED', delivery: { status: 'CONFIRMED' },
          });
          expect(stored).toMatchObject({ status: 'APPROVED', delivery: { status: 'CONFIRMED' }, reconciliationCase: null });
        } else {
          expect(response.body).toMatchObject({
            code: 'INSUFFICIENT_STOCK',
            details: { transactionId: order.id, productId: product.id, compensationStatus: 'COMPENSATION_PENDING' },
          });
          expect(stored).toMatchObject({
            status: 'ERROR', delivery: { status: 'CANCELLED' },
            reconciliationCase: {
              transactionId: order.id, exhaustedProductId: product.id,
              reason: 'PAID_STOCK_EXHAUSTED', status: 'COMPENSATION_PENDING',
            },
          });
          expect(stored.statusMessage).toContain('COMPENSATION_PENDING');
        }
      }
      expect(await db.paymentReconciliationCase.count({ where: { exhaustedProductId: product.id } })).toBe(1);
      expect(await stock(product.id)).toBe(0);
    } finally {
      arrivalTimeout.abort();
      releaseApproval.resolve(false);
      // Drain both writers before closing HTTP or dropping the suite's schema.
      try {
        await Promise.allSettled(requests);
      } finally {
        await app.close();
      }
    }
  }, 20_000);

  it('approves only one of two bound orders contending for the last unit and creates a single reconciliation case for the loser', async () => {
    const product = await createProduct(1);
    const boundOrders = [await placeBoundOrder(product.id), await placeBoundOrder(product.id)];
    const orders = boundOrders.map(({ transactionId }) => transactionId);
    expect(new Set(orders).size).toBe(2);

    const results = await approveAgainstLockedStock(product.id, orders);

    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    for (const [index, result] of results.entries()) {
      const { transactionId: orderId, gatewayTransactionId } = boundOrders[index]!;
      const stored = await persisted(orderId);
      if (result.ok) {
        expect(result.value).toMatchObject({ transactionId: orderId, status: 'APPROVED', delivery: { status: 'CONFIRMED' } });
        expect(stored).toMatchObject({
          status: 'APPROVED',
          gatewayTransactionId,
          delivery: { status: 'CONFIRMED' },
          reconciliationCase: null,
        });
      } else {
        expectStockConflict(result, orderId, product.id);
        expect(stored).toMatchObject({
          status: 'ERROR',
          gatewayTransactionId,
          delivery: { status: 'CANCELLED' },
          reconciliationCase: {
            transactionId: orderId,
            reason: 'PAID_STOCK_EXHAUSTED',
            status: 'COMPENSATION_PENDING',
            exhaustedProductId: product.id,
          },
        });
        expect(stored.statusMessage).toContain('COMPENSATION_PENDING');
      }
    }
    expect(await db.paymentReconciliationCase.count({ where: { transactionId: { in: orders } } })).toBe(1);
    expect(await stock(product.id)).toBe(0);
  }, 20_000);

  it('rolls back the earlier decrement when the later sorted product runs out and records one reconciliation case', async () => {
    const [earlierId, laterId] = [randomUUID(), randomUUID()].sort();
    const earlier = await createProduct(2, earlierId);
    const later = await createProduct(1, laterId);
    // Submit in reverse order so input order cannot account for the observed lock order.
    const { transactionId: orderId, gatewayTransactionId } = await placeBoundOrder(later.id, earlier.id);

    const [result] = await approveAgainstLockedStock(later.id, [orderId], { earlierId: earlier.id });

    const stored = await persisted(orderId);
    expect({
      status: stored.status,
      deliveryStatus: stored.delivery.status,
      gatewayTransactionId: stored.gatewayTransactionId,
      earlierStock: await stock(earlier.id),
      laterStock: await stock(later.id),
    }).toEqual({
      status: 'ERROR',
      deliveryStatus: 'CANCELLED',
      gatewayTransactionId,
      earlierStock: earlier.stock,
      laterStock: 0,
    });
    expect(stored.statusMessage).toContain('COMPENSATION_PENDING');
    expect(stored.reconciliationCase).toMatchObject({
      transactionId: orderId,
      reason: 'PAID_STOCK_EXHAUSTED',
      status: 'COMPENSATION_PENDING',
      exhaustedProductId: later.id,
    });
    expectStockConflict(result, orderId, later.id);

    // Racing duplicate approvals against an exhausted order must never create a second case or decrement stock.
    const dupProduct = await createProduct(0);
    const { transactionId: dupOrderId } = await placeBoundOrder(dupProduct.id);
    const dupResults = await Promise.all([approve(dupOrderId), approve(dupOrderId)]);
    const conflictCount = dupResults.filter((r) => !r.ok && r.error.code === 'INSUFFICIENT_STOCK').length;
    const replayCount = dupResults.filter((r) => r.ok && r.value.status === 'ERROR' && r.value.delivery.status === 'CANCELLED').length;
    expect({ conflictCount, replayCount }).toEqual({ conflictCount: 1, replayCount: 1 });
    expect(await db.paymentReconciliationCase.count({ where: { transactionId: dupOrderId } })).toBe(1);
    expect(await stock(dupProduct.id)).toBe(0);
  }, 20_000);

  it('aborts the entire settlement when reconciliation case insertion fails and allows replay to create the case', async () => {
    const [earlierId, laterId] = [randomUUID(), randomUUID()].sort();
    const earlier = await createProduct(2, earlierId);
    const later = await createProduct(0, laterId);
    const { transactionId: orderId } = await placeBoundOrder(later.id, earlier.id);

    await db.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION fail_reconciliation_insert() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'injected reconciliation case insert failure';
      END;
      $$ LANGUAGE plpgsql;
    `);
    await db.$executeRawUnsafe(`
      CREATE TRIGGER trg_fail_reconciliation_insert
      BEFORE INSERT ON payment_reconciliation_cases
      FOR EACH ROW EXECUTE FUNCTION fail_reconciliation_insert();
    `);

    try {
      const failed = await approve(orderId);
      expect(failed).toMatchObject({
        ok: false,
        error: { code: 'DATABASE_UNAVAILABLE', httpStatus: 503 },
      });

      const stillPending = await persisted(orderId);
      expect(stillPending).toMatchObject({
        status: 'PENDING',
        delivery: { status: 'PENDING' },
        reconciliationCase: null,
      });
      expect(await stock(earlier.id)).toBe(2);
      expect(await stock(later.id)).toBe(0);
      expect(await db.paymentReconciliationCase.count({ where: { transactionId: orderId } })).toBe(0);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS trg_fail_reconciliation_insert ON payment_reconciliation_cases`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_reconciliation_insert()`);
    }

    const replayed = await approve(orderId);
    expectStockConflict(replayed, orderId, later.id);

    const committed = await persisted(orderId);
    expect(committed).toMatchObject({
      status: 'ERROR',
      delivery: { status: 'CANCELLED' },
      reconciliationCase: {
        transactionId: orderId,
        reason: 'PAID_STOCK_EXHAUSTED',
        status: 'COMPENSATION_PENDING',
        exhaustedProductId: later.id,
      },
    });
    expect(committed.statusMessage).toContain('COMPENSATION_PENDING');
    expect(await stock(earlier.id)).toBe(2);
    expect(await stock(later.id)).toBe(0);
    expect(await db.paymentReconciliationCase.count({ where: { transactionId: orderId } })).toBe(1);
  }, 20_000);

  it('claims a single checkout graph under PostgreSQL contention without orphan rows', async () => {
    const product = await createProduct(5);
    const attemptKeyDigest = `digest-${randomUUID()}`;
    const requestFingerprint = `fp-${randomUUID()}`;
    const email = `claim-race-${randomUUID()}@example.test`;
    const makeClaimInput = (reference: string) => ({
      reference,
      currency: 'COP',
      subtotalCents: priceCents,
      baseFeeCents: BASE_FEE_CENTS,
      shippingFeeCents: calculateShippingCents(priceCents),
      totalAmountCents: calculateOrderTotalCents(priceCents),
      customer: { email, fullName: 'Race Buyer', phone: '3001234567' },
      delivery: { address: 'Calle 100', city: 'Bogotá', department: 'Bogotá' },
      items: [{ productId: product.id, quantity: 1, unitPriceCents: priceCents }],
      attemptKeyDigest,
      requestFingerprint,
    });

    const results = await Promise.all([
      repo.claimPending(makeClaimInput(`claim-ref-a-${randomUUID()}`)),
      repo.claimPending(makeClaimInput(`claim-ref-b-${randomUUID()}`)),
    ]);

    const winners = results.filter((r) => r.outcome === 'CLAIMED');
    const losers = results.filter((r) => r.outcome === 'EXISTING');
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);

    const winner = winners[0]!;
    const loser = losers[0]!;
    expect(loser.transaction.transactionId).toBe(winner.transaction.transactionId);
    expect(loser.transaction.reference).toBe(winner.transaction.reference);
    expect(loser.requestFingerprint).toBe(requestFingerprint);
    expect('attemptKeyDigest' in winner.transaction).toBe(false);
    expect('requestFingerprint' in winner.transaction).toBe(false);

    const found = await repo.findByAttemptKeyDigest(attemptKeyDigest);
    expect(found).toMatchObject({
      transaction: { transactionId: winner.transaction.transactionId, status: 'PENDING' },
      requestFingerprint,
    });

    const [txCount, customerCount, deliveryCount, itemCount] = await Promise.all([
      db.transaction.count({ where: { attemptKeyDigest } }),
      db.customer.count({ where: { email } }),
      db.delivery.count({ where: { customer: { email } } }),
      db.transactionItem.count({ where: { transaction: { customer: { email } } } }),
    ]);
    expect({ txCount, customerCount, deliveryCount, itemCount }).toEqual({
      txCount: 1,
      customerCount: 1,
      deliveryCount: 1,
      itemCount: 1,
    });
  }, 20_000);

  it('keeps legacy rows readable with null claim fields and does not treat unrelated unique violations as replay', async () => {
    const product = await createProduct(5);
    const legacyId = await placeOrder(product.id);
    const legacyRow = await db.transaction.findUniqueOrThrow({ where: { id: legacyId } });
    expect(legacyRow.attemptKeyDigest).toBeNull();
    expect(legacyRow.requestFingerprint).toBeNull();
    expect(await repo.findByIdWithDetails(legacyId)).toMatchObject({
      transactionId: legacyId,
      status: 'PENDING',
    });

    // Paired-nullability CHECK rejects half-populated attempt metadata at DB level.
    await expect(
      db.transaction.update({
        where: { id: legacyId },
        data: { attemptKeyDigest: `orphan-digest-${randomUUID()}` },
      }),
    ).rejects.toThrow();

    // Unrelated unique constraint violation (duplicate reference with a distinct attemptKeyDigest)
    // must propagate as an error rather than being treated as an idempotent replay.
    const distinctDigest = `distinct-digest-${randomUUID()}`;
    await expect(
      repo.claimPending({
        reference: legacyRow.reference,
        currency: 'COP',
        subtotalCents: priceCents,
        baseFeeCents: BASE_FEE_CENTS,
        shippingFeeCents: calculateShippingCents(priceCents),
        totalAmountCents: calculateOrderTotalCents(priceCents),
        customer: { email: `dup-ref-${randomUUID()}@example.test`, fullName: 'Dup Ref', phone: '3001234567' },
        delivery: { address: 'Calle 100', city: 'Bogotá', department: 'Bogotá' },
        items: [{ productId: product.id, quantity: 1, unitPriceCents: priceCents }],
        attemptKeyDigest: distinctDigest,
        requestFingerprint: `fp-${randomUUID()}`,
      }),
    ).rejects.toThrow();
    expect(await repo.findByAttemptKeyDigest(distinctDigest)).toBeNull();
  }, 20_000);
});
