import { createHash } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { CheckoutResultDto, CreateCheckoutRequestDto, ProductDto } from '@raiz-viva/shared';
import { GatewayTimeoutError, PaymentFailedError, PaymentGatewayUnavailableError } from '../../domain/errors/domain.error';
import type { PaymentGatewayPort } from '../../domain/ports/payment-gateway.port';
import type { ProductRepositoryPort } from '../../domain/ports/product.repository.port';
import type { TransactionRepositoryPort } from '../../domain/ports/transaction.repository.port';
import { ProcessCheckoutUseCase } from './process-checkout.use-case';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const productId = '11111111-1111-4111-8111-111111111111';
const transactionId = '22222222-2222-4222-8222-222222222222';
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
    attachGatewayTransactionId: jest.fn(),
    recordPendingReason: jest.fn(),
    findByIdWithDetails: jest.fn(),
    settleApprovedAtomically: jest.fn(),
    markTerminalNonApproved: jest.fn(),
  };
  let current: CheckoutResultDto;
  repo.createPending.mockImplementation(async (order) => current = {
    ...order, transactionId, status: 'PENDING', statusMessage: null, gatewayTransactionId: null,
    delivery: { ...order.delivery, postalCode: null, notes: null, status: 'PENDING' },
    items: order.items.map((item) => ({ ...item, productName: 'Fixture', productSlug: 'fixture', lineTotalCents: item.quantity * item.unitPriceCents })),
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  });
  repo.attachGatewayTransactionId.mockImplementation(async (_, gatewayTransactionId: string) => current = { ...current, gatewayTransactionId });
  repo.recordPendingReason.mockImplementation(async (_, statusMessage: string) => {
    if (current.status === 'PENDING' && current.gatewayTransactionId === null) {
      current = { ...current, statusMessage };
    }
    return current;
  });
  repo.findByIdWithDetails.mockImplementation(async () => current);
  repo.settleApprovedAtomically.mockImplementation(async () => ({ outcome: 'SETTLED', transaction: { ...current, status: 'APPROVED', delivery: { ...current.delivery, status: 'CONFIRMED' } } }));
  repo.markTerminalNonApproved.mockImplementation(async ({ status, statusMessage }) => ({ ...current, status, statusMessage, delivery: { ...current.delivery, status: 'CANCELLED' } }));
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

    expect(await useCase.execute(input)).toMatchObject({ ok: true, value: { status: 'APPROVED', delivery: { status: 'CONFIRMED' } } });
    expect(products.findManyByIds).toHaveBeenCalledWith([productId]);
    const [order] = repo.createPending.mock.calls[0]!;
    expect(order).toEqual({
      reference: expect.stringMatching(/^RV-TX-[0-9a-f-]{36}$/), currency: 'COP',
      subtotalCents: 3_000_000, baseFeeCents: 300_000, shippingFeeCents: 1_200_000, totalAmountCents: 4_500_000,
      items: [{ productId, quantity: 3, unitPriceCents: 1_000_000 }], customer: input.customer, delivery: input.delivery,
    });
    expect(gateway.createCardTransaction).toHaveBeenCalledWith(expect.objectContaining({
      reference: order.reference, amountInCents: 4_500_000, currency: 'COP', cardToken: input.cardToken,
      integritySignature: createHash('sha256').update(`${order.reference}4500000COP${fixtureSecret}`).digest('hex'),
    }));
    expect(gateway.getTransactionStatus.mock.calls).toEqual([['gateway-1'], ['gateway-1']]);
    expect(sleep.mock.calls).toEqual([[50]]);
    expect(repo.settleApprovedAtomically).toHaveBeenCalledWith(expect.objectContaining({ transactionId }));
  });

  it.each([['missing', 0, 'PRODUCT_NOT_FOUND'], ['short on stock', 2, 'INSUFFICIENT_STOCK']])(
    'rejects a product that is %s before creating records or charging', async (scenario, stock, code) => {
      const { useCase, products, repo, gateway } = setup();
      products.findManyByIds.mockResolvedValue(scenario === 'missing' ? [] : [{ id: productId, stock, priceCents: 1_000_000 } as ProductDto]);
      expect(await useCase.execute(input)).toMatchObject({ ok: false, error: { code } });
      expect(repo.createPending).not.toHaveBeenCalled();
      expect(gateway.createCardTransaction).not.toHaveBeenCalled();
    },
  );

  it('returns a declined payment with cancelled delivery', async () => {
    const { useCase, gateway, gatewayResult, repo } = setup();
    gateway.getTransactionStatus.mockImplementation(async () => gatewayResult('DECLINED'));
    expect(await useCase.execute(input)).toMatchObject({ ok: true, value: { status: 'DECLINED', delivery: { status: 'CANCELLED' } } });
    expect(repo.settleApprovedAtomically).not.toHaveBeenCalled();
  });

  it('returns the persisted pending payment when polling exhausts its budget', async () => {
    const { useCase, gateway, sleep } = setup();
    expect(await useCase.execute(input)).toMatchObject({ ok: true, value: { transactionId, status: 'PENDING', gatewayTransactionId: 'gateway-1' } });
    expect(gateway.getTransactionStatus).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[50], [75]]);
  });

  it('keeps the checkout pending after the read adapter exhausts its transport retries', async () => {
    const { useCase, gateway } = setup();
    gateway.getTransactionStatus.mockRejectedValue(new PaymentGatewayUnavailableError());
    expect(await useCase.execute(input)).toMatchObject({ ok: true, value: { transactionId, status: 'PENDING' } });
  });

  it('keeps the checkout pending with GATEWAY_TIMEOUT and never repeats an ambiguous create timeout', async () => {
    const { useCase, gateway, repo } = setup();
    gateway.createCardTransaction.mockRejectedValue(new GatewayTimeoutError());
    expect(await useCase.execute(input)).toMatchObject({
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
    const first = await useCase.execute(input);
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
    expect(await useCase.execute(input)).toMatchObject({
      ok: true,
      value: { status: 'APPROVED', gatewayTransactionId: 'webhook-winner-1', delivery: { status: 'CONFIRMED' } },
    });
  });

  it('does not expose raw gateway failure details', async () => {
    const { useCase, gateway } = setup();
    gateway.createCardTransaction.mockRejectedValue(new PaymentFailedError('internal details'));
    expect(await useCase.execute(input)).toMatchObject({ ok: true, value: { status: 'ERROR', statusMessage: 'PAYMENT_FAILED' } });
  });

  it.each([null, '   '])('fails closed for missing or blank integrity config (%p)', async (secret) => {
    const { useCase, products, repo, gateway } = setup(secret);
    expect(await useCase.execute(input)).toMatchObject({ ok: false, error: {
      code: 'PAYMENT_GATEWAY_UNAVAILABLE', message: 'Payment gateway integrity secret is not configured',
    } });
    expect(products.findManyByIds).not.toHaveBeenCalled();
    expect(repo.createPending).not.toHaveBeenCalled();
    expect(gateway.createCardTransaction).not.toHaveBeenCalled();
  });

  it.each([{ amountInCents: 1 }, { reference: 'unrelated' }, { currency: 'USD' }])(
    'keeps a mismatched create response pending and unbound instead of settling (%p)', async (mismatch) => {
      const { useCase, gateway, gatewayResult, repo } = setup();
      gateway.createCardTransaction.mockImplementation(async () => ({ ...gatewayResult('APPROVED'), ...mismatch }));
      expect(await useCase.execute(input)).toMatchObject({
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
      expect(await useCase.execute(input)).toMatchObject({ ok: false, error: { code: 'PAYMENT_GATEWAY_UNAVAILABLE' } });
      expect(repo.settleApprovedAtomically).not.toHaveBeenCalled();
    },
  );
});
