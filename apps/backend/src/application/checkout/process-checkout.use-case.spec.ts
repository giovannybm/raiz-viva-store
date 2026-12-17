import { createHash } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { CheckoutResultDto, CreateCheckoutRequestDto, ProductDto } from '@raiz-viva/shared';
import { GatewayTimeoutError, PaymentFailedError, PaymentGatewayUnavailableError } from '../../domain/errors/domain.error';
import type { PaymentGatewayPort } from '../../domain/ports/payment-gateway.port';
import type { ProductRepositoryPort } from '../../domain/ports/product.repository.port';
import type { TransactionRepositoryPort } from '../../domain/ports/transaction.repository.port';
import { HttpPaymentGatewayAdapter } from '../../infrastructure/payment/http-payment-gateway.adapter';
import { ProcessCheckoutUseCase } from './process-checkout.use-case';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const productId = '11111111-1111-4111-8111-111111111111';
const transactionId = '22222222-2222-4222-8222-222222222222';
const idempotencyKey = '33333333-3333-4333-8333-333333333333';
const fixtureSecret = 'fixture-integrity';
const input: CreateCheckoutRequestDto = {
  items: [{ productId, quantity: 1 }, { productId, quantity: 2 }],
  customer: { fullName: 'Test Buyer', email: 'buyer@example.test', phone: '3001234567' },
  delivery: { address: 'Calle 100', city: 'Bogotá', department: 'Bogotá' },
  cardToken: 'fixture-card', installments: 1, acceptanceToken: 'fixture-terms',
  acceptPersonalAuth: 'fixture-data-terms',
};

function setup(secret: string | null = fixtureSecret) {
  const products = { findManyByIds: jest.fn<Promise<ProductDto[]>, [string[]]>() };
  products.findManyByIds.mockResolvedValue([{ id: productId, stock: 3, priceCents: 1_000_000 } as ProductDto]);
  const repo = {
    createPending: jest.fn<ReturnType<TransactionRepositoryPort['createPending']>, Parameters<TransactionRepositoryPort['createPending']>>(),
    claimPending: jest.fn<ReturnType<TransactionRepositoryPort['claimPending']>, Parameters<TransactionRepositoryPort['claimPending']>>(),
    findByAttemptKeyDigest: jest.fn<ReturnType<TransactionRepositoryPort['findByAttemptKeyDigest']>, Parameters<TransactionRepositoryPort['findByAttemptKeyDigest']>>(),
    attachGatewayTransactionId: jest.fn(),
    recordPendingReason: jest.fn(),
    findByIdWithDetails: jest.fn(),
    settleApprovedAtomically: jest.fn(),
    markTerminalNonApproved: jest.fn(),
  };
  let current: CheckoutResultDto;
  const attempts = new Map<string, { transaction: CheckoutResultDto; requestFingerprint: string }>();
  repo.findByAttemptKeyDigest.mockImplementation(async (digest) => attempts.get(digest) ?? null);
  repo.claimPending.mockImplementation(async (order) => {
    const existing = attempts.get(order.attemptKeyDigest);
    if (existing) {
      return { outcome: 'EXISTING', transaction: existing.transaction, requestFingerprint: existing.requestFingerprint };
    }
    current = {
      reference: order.reference,
      currency: order.currency,
      subtotalCents: order.subtotalCents,
      baseFeeCents: order.baseFeeCents,
      shippingFeeCents: order.shippingFeeCents,
      totalAmountCents: order.totalAmountCents,
      customer: order.customer,
      transactionId,
      status: 'PENDING',
      statusMessage: null,
      gatewayTransactionId: null,
      delivery: { ...order.delivery, postalCode: order.delivery.postalCode ?? null, notes: order.delivery.notes ?? null, status: 'PENDING' },
      items: order.items.map((item) => ({ ...item, productName: 'Fixture', productSlug: 'fixture', lineTotalCents: item.quantity * item.unitPriceCents })),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    attempts.set(order.attemptKeyDigest, { transaction: current, requestFingerprint: order.requestFingerprint });
    return { outcome: 'CLAIMED', transaction: current };
  });
  repo.createPending.mockImplementation(async (order) => current = {
    ...order, transactionId, status: 'PENDING', statusMessage: null, gatewayTransactionId: null,
    delivery: { ...order.delivery, postalCode: null, notes: null, status: 'PENDING' },
    items: order.items.map((item) => ({ ...item, productName: 'Fixture', productSlug: 'fixture', lineTotalCents: item.quantity * item.unitPriceCents })),
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  });
  const syncAttempt = () => {
    for (const entry of attempts.values()) {
      if (entry.transaction.transactionId === current.transactionId) {
        entry.transaction = current;
      }
    }
  };
  repo.attachGatewayTransactionId.mockImplementation(async (_, gatewayTransactionId: string) => {
    current = { ...current, gatewayTransactionId };
    syncAttempt();
    return current;
  });
  repo.recordPendingReason.mockImplementation(async (_, statusMessage: string) => {
    if (current.status === 'PENDING' && current.gatewayTransactionId === null) {
      current = { ...current, statusMessage };
      syncAttempt();
    }
    return current;
  });
  repo.findByIdWithDetails.mockImplementation(async () => current);
  repo.settleApprovedAtomically.mockImplementation(async () => {
    current = { ...current, status: 'APPROVED', delivery: { ...current.delivery, status: 'CONFIRMED' } };
    syncAttempt();
    return { outcome: 'SETTLED', transaction: current };
  });
  repo.markTerminalNonApproved.mockImplementation(async ({ status, statusMessage }) => {
    current = { ...current, status, statusMessage: statusMessage ?? null, delivery: { ...current.delivery, status: 'CANCELLED' } };
    syncAttempt();
    return current;
  });
  const gatewayResult = (status: CheckoutResultDto['status']) => ({
    gatewayTransactionId: 'gateway-1', status, reference: current.reference,
    amountInCents: current.totalAmountCents, currency: current.currency,
  });
  const gateway = {
    createCardTransaction: jest.fn(async (_request: Parameters<PaymentGatewayPort['createCardTransaction']>[0]) => gatewayResult('PENDING')),
    getTransactionStatus: jest.fn(async (_gatewayId: string) => gatewayResult('PENDING')),
  };
  const config = new ConfigService({
    PAYMENT_INTEGRITY_SECRET: secret ?? '', PAYMENT_POLL_MAX_ATTEMPTS: 3,
    PAYMENT_POLL_BASE_DELAY_MS: 100, PAYMENT_POLL_MAX_DELAY_MS: 150,
  });
  if (secret === null) jest.spyOn(config, 'get').mockReturnValue(undefined);
  const sleep = jest.fn(async (_ms: number) => {});
  const useCase = new ProcessCheckoutUseCase(products as unknown as ProductRepositoryPort,
    repo as unknown as TransactionRepositoryPort, gateway as unknown as PaymentGatewayPort,
    new SettleTransactionUseCase(repo as unknown as TransactionRepositoryPort), config, { sleep, random: () => 0.5 });
  return { useCase, products, repo, gateway, gatewayResult, sleep };
}

describe('ProcessCheckoutUseCase', () => {
  it('prices the aggregated cart and settles a polled approval', async () => {
    const { useCase, products, repo, gateway, gatewayResult, sleep } = setup();
    gateway.getTransactionStatus.mockImplementationOnce(async () => gatewayResult('PENDING'))
      .mockImplementationOnce(async () => gatewayResult('APPROVED'));

    expect(await useCase.execute(input, idempotencyKey)).toMatchObject({ ok: true, value: { status: 'APPROVED', delivery: { status: 'CONFIRMED' } } });
    expect(products.findManyByIds).toHaveBeenCalledWith([productId]);
    const [order] = repo.claimPending.mock.calls[0]!;
    expect(order).toEqual({
      reference: expect.stringMatching(/^RV-TX-[0-9a-f-]{36}$/), currency: 'COP',
      subtotalCents: 3_000_000, baseFeeCents: 300_000, shippingFeeCents: 1_200_000, totalAmountCents: 4_500_000,
      items: [{ productId, quantity: 3, unitPriceCents: 1_000_000 }], customer: input.customer, delivery: input.delivery,
      attemptKeyDigest: expect.stringMatching(/^[0-9a-f]{64}$/),
      requestFingerprint: expect.stringMatching(/^v1:[0-9a-f]{64}$/),
    });
    for (const secretValue of [idempotencyKey, input.cardToken, input.acceptanceToken, input.acceptPersonalAuth, fixtureSecret]) {
      expect(order.attemptKeyDigest).not.toContain(secretValue);
      expect(order.requestFingerprint).not.toContain(secretValue);
    }
    expect(gateway.createCardTransaction).toHaveBeenCalledWith(expect.objectContaining({
      reference: order.reference, amountInCents: 4_500_000, currency: 'COP', cardToken: input.cardToken,
      integritySignature: createHash('sha256').update(`${order.reference}4500000COP${fixtureSecret}`).digest('hex'),
    }));
    expect(gateway.getTransactionStatus.mock.calls).toEqual([
      ['gateway-1', expect.objectContaining({ deadlineMs: expect.any(Number), now: expect.any(Function) })],
      ['gateway-1', expect.objectContaining({ deadlineMs: expect.any(Number), now: expect.any(Function) })],
    ]);
    expect(sleep.mock.calls).toEqual([[50]]);
    expect(repo.settleApprovedAtomically).toHaveBeenCalledWith(expect.objectContaining({ transactionId }));
  });

  it.each([['missing', 0, 'PRODUCT_NOT_FOUND'], ['short on stock', 2, 'INSUFFICIENT_STOCK']])(
    'rejects a product that is %s before creating records or charging', async (scenario, stock, code) => {
      const { useCase, products, repo, gateway } = setup();
      products.findManyByIds.mockResolvedValue(scenario === 'missing' ? [] : [{ id: productId, stock, priceCents: 1_000_000 } as ProductDto]);
      expect(await useCase.execute(input, idempotencyKey)).toMatchObject({ ok: false, error: { code } });
      expect(repo.claimPending).not.toHaveBeenCalled();
      expect(gateway.createCardTransaction).not.toHaveBeenCalled();
    },
  );

  it('returns a declined payment with cancelled delivery', async () => {
    const { useCase, gateway, gatewayResult, repo } = setup();
    gateway.getTransactionStatus.mockImplementation(async () => gatewayResult('DECLINED'));
    expect(await useCase.execute(input, idempotencyKey)).toMatchObject({ ok: true, value: { status: 'DECLINED', delivery: { status: 'CANCELLED' } } });
    expect(repo.settleApprovedAtomically).not.toHaveBeenCalled();
  });

  it('returns the persisted pending payment when polling exhausts its budget', async () => {
    const { useCase, gateway, sleep } = setup();
    expect(await useCase.execute(input, idempotencyKey)).toMatchObject({ ok: true, value: { transactionId, status: 'PENDING', gatewayTransactionId: 'gateway-1' } });
    expect(gateway.getTransactionStatus).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[50], [75]]);
  });

  it('keeps the checkout pending after the read adapter exhausts its transport retries', async () => {
    const { useCase, gateway } = setup();
    gateway.getTransactionStatus.mockRejectedValue(new PaymentGatewayUnavailableError());
    expect(await useCase.execute(input, idempotencyKey)).toMatchObject({ ok: true, value: { transactionId, status: 'PENDING' } });
  });

  it('keeps the checkout pending with GATEWAY_TIMEOUT and never repeats an ambiguous create timeout', async () => {
    const { useCase, gateway, repo } = setup();
    gateway.createCardTransaction.mockRejectedValue(new GatewayTimeoutError());
    expect(await useCase.execute(input, idempotencyKey)).toMatchObject({
      ok: true,
      value: { transactionId, status: 'PENDING', statusMessage: 'GATEWAY_TIMEOUT', gatewayTransactionId: null, delivery: { status: 'PENDING' } },
    });
    expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);
    expect(gateway.getTransactionStatus).not.toHaveBeenCalled();
    expect(repo.recordPendingReason).toHaveBeenCalledWith(transactionId, 'GATEWAY_TIMEOUT');
    expect(repo.markTerminalNonApproved).not.toHaveBeenCalled();
  });

  it('keeps the checkout pending with a safe reason on unproven gateway create failures and preserves concurrent winners', async () => {
    const { useCase, gateway, repo } = setup();
    gateway.createCardTransaction.mockRejectedValueOnce(new PaymentGatewayUnavailableError('raw upstream body'));
    const first = await useCase.execute(input, idempotencyKey);
    expect(first).toMatchObject({
      ok: true,
      value: { transactionId, status: 'PENDING', statusMessage: 'PAYMENT_CONFIRMATION_PENDING', gatewayTransactionId: null, delivery: { status: 'PENDING' } },
    });
    expect(repo.markTerminalNonApproved).not.toHaveBeenCalled();

    repo.recordPendingReason.mockResolvedValueOnce({
      ...(first.ok ? first.value : ({} as CheckoutResultDto)),
      status: 'APPROVED',
      gatewayTransactionId: 'webhook-winner-1',
      statusMessage: null,
      delivery: { ...(first.ok ? first.value.delivery : ({} as CheckoutResultDto['delivery'])), status: 'CONFIRMED' },
    });
    gateway.createCardTransaction.mockRejectedValueOnce(new GatewayTimeoutError());
    expect(await useCase.execute(input, '44444444-4444-4444-8444-444444444444')).toMatchObject({
      ok: true,
      value: { status: 'APPROVED', gatewayTransactionId: 'webhook-winner-1', delivery: { status: 'CONFIRMED' } },
    });
  });

  it('does not expose raw gateway failure details', async () => {
    const { useCase, gateway } = setup();
    gateway.createCardTransaction.mockRejectedValue(new PaymentFailedError('internal details'));
    expect(await useCase.execute(input, idempotencyKey)).toMatchObject({ ok: true, value: { status: 'ERROR', statusMessage: 'PAYMENT_FAILED' } });
  });

  it.each([null, '   '])('fails closed for missing or blank integrity config (%p)', async (secret) => {
    const { useCase, products, repo, gateway } = setup(secret);
    expect(await useCase.execute(input, idempotencyKey)).toMatchObject({ ok: false, error: {
      code: 'PAYMENT_GATEWAY_UNAVAILABLE', message: 'Payment gateway integrity secret is not configured',
    } });
    expect(products.findManyByIds).not.toHaveBeenCalled();
    expect(repo.claimPending).not.toHaveBeenCalled();
    expect(gateway.createCardTransaction).not.toHaveBeenCalled();
  });

  it.each([{ amountInCents: 1 }, { reference: 'unrelated' }, { currency: 'USD' }])(
    'keeps a mismatched create response pending and unbound instead of settling (%p)', async (mismatch) => {
      const { useCase, gateway, gatewayResult, repo } = setup();
      gateway.createCardTransaction.mockImplementation(async () => ({ ...gatewayResult('APPROVED'), ...mismatch }));
      expect(await useCase.execute(input, idempotencyKey)).toMatchObject({
        ok: true,
        value: { transactionId, status: 'PENDING', statusMessage: 'PAYMENT_CONFIRMATION_PENDING', gatewayTransactionId: null, delivery: { status: 'PENDING' } },
      });
      expect(repo.attachGatewayTransactionId).not.toHaveBeenCalled();
      expect(repo.settleApprovedAtomically).not.toHaveBeenCalled();
      expect(repo.recordPendingReason).toHaveBeenCalledWith(transactionId, 'PAYMENT_CONFIRMATION_PENDING');
    },
  );

  it.each([{ gatewayTransactionId: 'other' }, { amountInCents: 1 }, { reference: 'unrelated' }])(
    'does not settle from a mismatched poll response (%p)', async (mismatch) => {
      const { useCase, gateway, gatewayResult, repo } = setup();
      gateway.getTransactionStatus.mockImplementation(async () => ({ ...gatewayResult('APPROVED'), ...mismatch }));
      expect(await useCase.execute(input, idempotencyKey)).toMatchObject({ ok: false, error: { code: 'PAYMENT_GATEWAY_UNAVAILABLE' } });
      expect(repo.settleApprovedAtomically).not.toHaveBeenCalled();
    },
  );

  it('caps checkout polling at one 20,000 ms monotonic deadline across retries, sleeps, delayed fetch, and stalled body', async () => {
    let nowMs = 1_000;
    const activeTimers = new Map<number, { due: number; fn: () => void }>();
    let nextTimerId = 1;
    const advanceTo = (targetMs: number) => {
      while (true) {
        let nextId: number | undefined;
        let nextDue = Infinity;
        for (const [id, timer] of activeTimers) {
          if (timer.due <= targetMs && timer.due < nextDue) {
            nextDue = timer.due;
            nextId = id;
          }
        }
        if (nextId === undefined) break;
        const timer = activeTimers.get(nextId)!;
        activeTimers.delete(nextId);
        nowMs = Math.max(nowMs, timer.due);
        timer.fn();
      }
      nowMs = Math.max(nowMs, targetMs);
    };

    const clock = {
      now: () => nowMs,
      random: () => 0.5,
      sleep: jest.fn(async (ms: number) => {
        advanceTo(nowMs + ms);
      }),
      setTimeout: (fn: () => void, ms: number) => {
        const id = nextTimerId++;
        activeTimers.set(id, { due: nowMs + Math.max(0, ms), fn });
        return id;
      },
      clearTimeout: (handle: unknown) => {
        activeTimers.delete(handle as number);
      },
    };

    const { products, repo } = setup();
    const config = new ConfigService({
      PAYMENT_GATEWAY_URL: 'https://gateway.example.test/v1',
      PAYMENT_PUBLIC_KEY: 'fixture-pub',
      PAYMENT_PRIVATE_KEY: 'fixture-priv',
      PAYMENT_INTEGRITY_SECRET: fixtureSecret,
      PAYMENT_POLL_MAX_ATTEMPTS: 6,
      PAYMENT_POLL_BASE_DELAY_MS: 4_000,
      PAYMENT_POLL_MAX_DELAY_MS: 8_000,
    });

    const abortedSignals: AbortSignal[] = [];
    let getCallCount = 0;
    let createReference = '';
    const fetchImpl = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(async (url, init) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { reference: string; amount_in_cents: number };
        createReference = body.reference;
        return Response.json({
          data: { id: 'gw-budget-1', reference: createReference, amount_in_cents: body.amount_in_cents, currency: 'COP', status: 'PENDING' },
        });
      }
      getCallCount += 1;
      const signal = init?.signal as AbortSignal | undefined;
      if (getCallCount === 1) {
        // Delayed response (6,000 ms) returning PENDING.
        advanceTo(nowMs + 6_000);
        return Response.json({
          data: { id: 'gw-budget-1', reference: createReference, amount_in_cents: 4_500_000, currency: 'COP', status: 'PENDING' },
        });
      }
      if (getCallCount === 2) {
        // Transient 503 after 5,000 ms (triggers inner retry sleep).
        advanceTo(nowMs + 5_000);
        return new Response('busy', { status: 503 });
      }
      if (getCallCount === 3) {
        // Stalled response body that never resolves unless aborted by the remaining deadline.
        const stalledResponse = {
          ok: true,
          status: 200,
          body: { cancel: jest.fn(async () => {}) },
          json: jest.fn(() => new Promise<unknown>((_, reject) => {
            if (signal?.aborted) {
              abortedSignals.push(signal);
              reject(new DOMException('aborted', 'AbortError'));
              return;
            }
            signal?.addEventListener('abort', () => {
              abortedSignals.push(signal);
              reject(new DOMException('aborted', 'AbortError'));
            }, { once: true });
            // Simulate wall-clock advancing past the 20s deadline while body stalls.
            advanceTo(1_000 + 20_000);
          })),
        } as unknown as Response;
        return stalledResponse;
      }
      throw new Error(`Unexpected GET call #${getCallCount} after deadline`);
    });

    const adapter = new HttpPaymentGatewayAdapter(config, fetchImpl, clock);
    const useCase = new ProcessCheckoutUseCase(
      products as unknown as ProductRepositoryPort,
      repo as unknown as TransactionRepositoryPort,
      adapter,
      new SettleTransactionUseCase(repo as unknown as TransactionRepositoryPort),
      config,
      clock,
    );

    const startMs = nowMs;
    const result = await useCase.execute(input, idempotencyKey);
    const elapsedMs = nowMs - startMs;

    expect(result).toMatchObject({
      ok: true,
      value: { transactionId, status: 'PENDING', gatewayTransactionId: 'gw-budget-1', delivery: { status: 'PENDING' } },
    });
    expect(elapsedMs).toBeLessThanOrEqual(20_000);
    expect(abortedSignals.length).toBeGreaterThanOrEqual(1);
    expect(activeTimers.size).toBe(0);
    expect(getCallCount).toBe(3);
    expect(repo.markTerminalNonApproved).not.toHaveBeenCalled();
  });

  it('rejects late terminal poll evidence after 20,000 ms and returns any concurrent persisted webhook winner', async () => {
    let nowMs = 500;
    const clock = {
      now: () => nowMs,
      random: () => 0.5,
      sleep: jest.fn(async (ms: number) => {
        nowMs += ms;
      }),
    };
    const { products, repo, gateway, gatewayResult } = setup();
    const config = new ConfigService({
      PAYMENT_INTEGRITY_SECRET: fixtureSecret,
      PAYMENT_POLL_MAX_ATTEMPTS: 6,
      PAYMENT_POLL_BASE_DELAY_MS: 500,
      PAYMENT_POLL_MAX_DELAY_MS: 8000,
    });
    gateway.getTransactionStatus.mockImplementationOnce(async () => {
      nowMs += 20_500; // Arrives after the 20,000 ms deadline.
      return gatewayResult('DECLINED');
    });
    repo.findByIdWithDetails.mockImplementationOnce(async () => ({
      transactionId,
      reference: 'RV-TX-winner',
      currency: 'COP',
      subtotalCents: 3_000_000,
      baseFeeCents: 300_000,
      shippingFeeCents: 1_200_000,
      totalAmountCents: 4_500_000,
      status: 'APPROVED',
      statusMessage: null,
      gatewayTransactionId: 'gateway-1',
      customer: input.customer,
      delivery: { ...input.delivery, postalCode: null, notes: null, status: 'CONFIRMED' },
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));

    const useCase = new ProcessCheckoutUseCase(
      products as unknown as ProductRepositoryPort,
      repo as unknown as TransactionRepositoryPort,
      gateway as unknown as PaymentGatewayPort,
      new SettleTransactionUseCase(repo as unknown as TransactionRepositoryPort),
      config,
      clock,
    );

    const result = await useCase.execute(input, idempotencyKey);
    expect(result).toMatchObject({
      ok: true,
      value: { transactionId, status: 'APPROVED', gatewayTransactionId: 'gateway-1', delivery: { status: 'CONFIRMED' } },
    });
    expect(repo.markTerminalNonApproved).not.toHaveBeenCalled();
    expect(repo.settleApprovedAtomically).not.toHaveBeenCalled();
  });

  it.each(['', 'not-a-uuid', '550e8400-e29b-11d4-a716-446655440000', `${idempotencyKey}, ${idempotencyKey}`])(
    'rejects malformed idempotency key (%p) with 400 VALIDATION_ERROR without echoing it or touching DB/gateway',
    async (badKey) => {
      const { useCase, products, repo, gateway } = setup();
      const result = await useCase.execute(input, badKey);
      expect(result).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR', httpStatus: 400 } });
      if (!result.ok && badKey) {
        expect(result.error.message).not.toContain(badKey);
      }
      expect(products.findManyByIds).not.toHaveBeenCalled();
      expect(repo.findByAttemptKeyDigest).not.toHaveBeenCalled();
      expect(repo.claimPending).not.toHaveBeenCalled();
      expect(gateway.createCardTransaction).not.toHaveBeenCalled();
    },
  );

  it('replays a claimed attempt across case-insensitive key, equivalent cart/delivery representations, and zero stock without calling gateway again', async () => {
    const { useCase, products, gateway, gatewayResult } = setup();
    gateway.getTransactionStatus.mockImplementation(async () => gatewayResult('APPROVED'));

    const first = await useCase.execute(input, idempotencyKey);
    expect(first).toMatchObject({ ok: true, value: { transactionId, status: 'APPROVED' } });
    expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);

    // Stock drops to zero and catalog price mutates — replay must still succeed with the original order.
    products.findManyByIds.mockResolvedValue([{ id: productId, stock: 0, priceCents: 9_999_999 } as ProductDto]);

    const equivalent: CreateCheckoutRequestDto = {
      acceptPersonalAuth: input.acceptPersonalAuth,
      acceptanceToken: input.acceptanceToken,
      installments: input.installments,
      cardToken: input.cardToken,
      delivery: { ...input.delivery, postalCode: undefined, notes: undefined },
      customer: { phone: input.customer.phone, email: input.customer.email, fullName: input.customer.fullName },
      items: [{ productId: productId.toUpperCase(), quantity: 3 }],
    };

    const replay = await useCase.execute(equivalent, idempotencyKey.toUpperCase());
    expect(replay).toEqual(first);
    expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);
    expect(products.findManyByIds).toHaveBeenCalledTimes(1);
  });

  it('rechecks attempt lookup when preflight stock check fails due to a concurrent committed claim', async () => {
    const { useCase, products, repo, gateway, gatewayResult } = setup();
    gateway.getTransactionStatus.mockImplementation(async () => gatewayResult('APPROVED'));
    const first = await useCase.execute(input, idempotencyKey);
    expect(first.ok).toBe(true);

    // Simulate a racing request that missed the initial lookup before Request A committed,
    // then observed 0 stock during preflight and rechecked the attempt table.
    const saved = await repo.findByAttemptKeyDigest.mock.results[0]!.value;
    expect(saved).toBeNull();
    repo.findByAttemptKeyDigest.mockResolvedValueOnce(null);
    products.findManyByIds.mockResolvedValueOnce([{ id: productId, stock: 0, priceCents: 1_000_000 } as ProductDto]);

    const raced = await useCase.execute(input, idempotencyKey);
    expect(raced).toEqual(first);
    expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);
  });

  it('returns 409 IDEMPOTENCY_CONFLICT without details when reusing a key with any changed input field', async () => {
    const { useCase, gateway, gatewayResult } = setup();
    gateway.getTransactionStatus.mockImplementation(async () => gatewayResult('APPROVED'));
    const first = await useCase.execute(input, idempotencyKey);
    expect(first.ok).toBe(true);

    const mutations: CreateCheckoutRequestDto[] = [
      { ...input, items: [{ productId, quantity: 2 }] },
      { ...input, customer: { ...input.customer, email: 'other@example.test' } },
      { ...input, delivery: { ...input.delivery, address: 'Calle 200' } },
      { ...input, delivery: { ...input.delivery, notes: 'Leave at door' } },
      { ...input, installments: 3 },
      { ...input, cardToken: 'different-card-token' },
      { ...input, acceptanceToken: 'different-terms' },
      { ...input, acceptPersonalAuth: 'different-privacy' },
    ];

    for (const mutated of mutations) {
      const conflict = await useCase.execute(mutated, idempotencyKey);
      expect(conflict).toMatchObject({
        ok: false,
        error: { code: 'IDEMPOTENCY_CONFLICT', httpStatus: 409, details: undefined },
      });
      if (!conflict.ok) {
        expect(conflict.error.message).not.toContain(transactionId);
        expect(conflict.error.message).not.toContain(idempotencyKey);
      }
    }
    expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);
  });

  it('returns the persisted winner when claimPending reports a concurrent unique conflict', async () => {
    const { useCase, repo, gateway, gatewayResult } = setup();
    gateway.getTransactionStatus.mockImplementation(async () => gatewayResult('APPROVED'));
    const first = await useCase.execute(input, idempotencyKey);
    expect(first.ok).toBe(true);

    // Force initial lookup to miss so the call reaches claimPending and hits EXISTING.
    repo.findByAttemptKeyDigest.mockResolvedValueOnce(null);
    const second = await useCase.execute(input, idempotencyKey);
    expect(second).toEqual(first);
    expect(gateway.createCardTransaction).toHaveBeenCalledTimes(1);
  });
});
