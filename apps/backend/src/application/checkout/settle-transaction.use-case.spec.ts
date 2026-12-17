import type { CheckoutResultDto } from '@raiz-viva/shared';
import { ok } from '../../domain/common/result';
import {
  DatabaseUnavailableError,
  InsufficientStockError,
  TransactionNotFoundError,
} from '../../domain/errors/domain.error';
import type { TransactionRepositoryPort } from '../../domain/ports/transaction.repository.port';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const transactionId = '11111111-1111-4111-8111-111111111111';
const productId = '22222222-2222-4222-8222-222222222222';
const gatewayTransactionId = 'gateway-transaction';

const pending: CheckoutResultDto = {
  transactionId,
  reference: 'checkout-reference',
  gatewayTransactionId,
  status: 'PENDING',
  statusMessage: null,
  currency: 'COP',
  subtotalCents: 1_000_000,
  baseFeeCents: 300_000,
  shippingFeeCents: 1_200_000,
  totalAmountCents: 2_500_000,
  customer: { fullName: 'Test Shopper', email: 'shopper@example.test', phone: '3000000000' },
  delivery: {
    address: 'Test Address', city: 'Bogotá', department: 'Bogotá',
    postalCode: null, notes: null, status: 'PENDING',
  },
  items: [{
    productId, productName: 'Test Product', productSlug: 'test-product',
    quantity: 1, unitPriceCents: 1_000_000, lineTotalCents: 1_000_000,
  }],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const approved: CheckoutResultDto = {
  ...pending,
  status: 'APPROVED',
  delivery: { ...pending.delivery, status: 'CONFIRMED' },
};

function createFakeTransactionRepo(): jest.Mocked<TransactionRepositoryPort> {
  return {
    createPending: jest.fn(),
    claimPending: jest.fn(),
    findByAttemptKeyDigest: jest.fn(),
    attachGatewayTransactionId: jest.fn(),
    recordPendingReason: jest.fn(),
    findByIdWithDetails: jest.fn().mockResolvedValue(pending),
    findByGatewayTransactionId: jest.fn(),
    findByReferenceWithDetails: jest.fn(),
    settleApprovedAtomically: jest.fn(),
    markTerminalNonApproved: jest.fn(),
  };
}

describe('SettleTransactionUseCase', () => {
  it('returns the approved checkout with confirmed delivery', async () => {
    const repo = createFakeTransactionRepo();
    repo.settleApprovedAtomically.mockResolvedValue({ outcome: 'SETTLED', transaction: approved });

    const result = await new SettleTransactionUseCase(repo).execute({
      transactionId, status: 'APPROVED', gatewayTransactionId, statusMessage: 'Approved',
    });

    expect(result).toEqual(ok(approved));
    expect(repo.settleApprovedAtomically).toHaveBeenCalledWith({
      transactionId, gatewayTransactionId, statusMessage: 'Approved',
    });
    expect(repo.markTerminalNonApproved).not.toHaveBeenCalled();
  });

  it('returns an already settled checkout idempotently', async () => {
    const repo = createFakeTransactionRepo();
    repo.settleApprovedAtomically.mockResolvedValue({ outcome: 'ALREADY_SETTLED', transaction: approved });

    const result = await new SettleTransactionUseCase(repo).execute({ transactionId, status: 'APPROVED' });

    expect(result).toEqual(ok(approved));
    expect(repo.settleApprovedAtomically).toHaveBeenCalledTimes(1);
    expect(repo.markTerminalNonApproved).not.toHaveBeenCalled();
  });

  it('returns HTTP 409 with safe transaction identity and compensationStatus on paid stock exhaustion', async () => {
    const repo = createFakeTransactionRepo();
    repo.settleApprovedAtomically.mockResolvedValue({
      outcome: 'INSUFFICIENT_STOCK',
      productId,
      transaction: {
        ...pending,
        status: 'ERROR',
        statusMessage: 'COMPENSATION_PENDING: Payment approved but stock was exhausted during final settlement; manual compensation is pending',
        delivery: { ...pending.delivery, status: 'CANCELLED' },
      },
    });

    const result = await new SettleTransactionUseCase(repo).execute({ transactionId, status: 'APPROVED' });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INSUFFICIENT_STOCK',
        httpStatus: 409,
        details: {
          productId,
          transactionId,
          compensationStatus: 'COMPENSATION_PENDING',
        },
      },
    });
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(InsufficientStockError);
      expect(result.error.message.toLowerCase()).toContain('compensation');
    }
  });

  it.each(['DECLINED', 'VOIDED', 'ERROR'] as const)('returns %s with cancelled delivery and no stock write', async (status) => {
    const repo = createFakeTransactionRepo();
    const cancelled: CheckoutResultDto = {
      ...pending,
      status,
      statusMessage: 'Not approved',
      delivery: { ...pending.delivery, status: 'CANCELLED' },
    };
    repo.markTerminalNonApproved.mockResolvedValue(cancelled);

    const result = await new SettleTransactionUseCase(repo).execute({
      transactionId, status, gatewayTransactionId, statusMessage: 'Not approved',
    });

    expect(result).toEqual(ok(cancelled));
    expect(repo.markTerminalNonApproved).toHaveBeenCalledWith({
      transactionId, status, gatewayTransactionId, statusMessage: 'Not approved',
    });
    expect(repo.settleApprovedAtomically).not.toHaveBeenCalled();
  });

  it('reads current state without settling when the gateway reports pending', async () => {
    const repo = createFakeTransactionRepo();

    const result = await new SettleTransactionUseCase(repo).execute({ transactionId, status: 'PENDING' });

    expect(result).toEqual(ok(pending));
    expect(repo.findByIdWithDetails).toHaveBeenCalledWith(transactionId);
    expect(repo.markTerminalNonApproved).not.toHaveBeenCalled();
    expect(repo.settleApprovedAtomically).not.toHaveBeenCalled();
  });

  it('returns a not-found error when the pending checkout is missing', async () => {
    const repo = createFakeTransactionRepo();
    repo.findByIdWithDetails.mockResolvedValue(null);

    const result = await new SettleTransactionUseCase(repo).execute({ transactionId, status: 'PENDING' });

    expect(result).toMatchObject({ ok: false, error: { code: 'TRANSACTION_NOT_FOUND', httpStatus: 404 } });
  });

  it('preserves the repository domain error', async () => {
    const repo = createFakeTransactionRepo();
    const error = new TransactionNotFoundError();
    repo.settleApprovedAtomically.mockRejectedValue(error);

    const result = await new SettleTransactionUseCase(repo).execute({ transactionId, status: 'APPROVED' });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe(error);
  });

  it('wraps unexpected persistence failures without exposing their details', async () => {
    const repo = createFakeTransactionRepo();
    repo.markTerminalNonApproved.mockRejectedValue(new Error('internal database detail'));

    const result = await new SettleTransactionUseCase(repo).execute({ transactionId, status: 'ERROR' });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'DATABASE_UNAVAILABLE', httpStatus: 503, message: 'Database service is unavailable' },
    });
    if (!result.ok) expect(result.error).toBeInstanceOf(DatabaseUnavailableError);
  });
});
