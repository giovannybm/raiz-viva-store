import type { CheckoutResultDto } from '@raiz-viva/shared';
import { ok } from '../../domain/common/result';
import {
  DatabaseUnavailableError,
  PaymentGatewayUnavailableError,
  TransactionNotFoundError,
} from '../../domain/errors/domain.error';
import type { PaymentGatewayPort } from '../../domain/ports/payment-gateway.port';
import type { TransactionRepositoryPort } from '../../domain/ports/transaction.repository.port';
import { GetTransactionStatusUseCase } from './get-transaction-status.use-case';
import type { SettleTransactionUseCase } from './settle-transaction.use-case';

const validTransactionId = '11111111-1111-4111-8111-111111111111';
const gatewayTransactionId = 'gw-tx-001';

const basePendingOrder: CheckoutResultDto = {
  transactionId: validTransactionId,
  reference: 'RV-ORDER-001',
  gatewayTransactionId,
  status: 'PENDING',
  statusMessage: null,
  currency: 'COP',
  subtotalCents: 1_000_000,
  baseFeeCents: 300_000,
  shippingFeeCents: 1_200_000,
  totalAmountCents: 2_500_000,
  customer: {
    fullName: 'Test Shopper',
    email: 'shopper@example.test',
    phone: '3000000000',
  },
  delivery: {
    address: 'Calle 10 # 20-30',
    city: 'Bogotá',
    department: 'Bogotá',
    postalCode: null,
    notes: null,
    status: 'PENDING',
  },
  items: [
    {
      productId: '22222222-2222-4222-8222-222222222222',
      productName: 'Test Extract',
      productSlug: 'test-extract',
      quantity: 1,
      unitPriceCents: 1_000_000,
      lineTotalCents: 1_000_000,
    },
  ],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function createDeps() {
  const transactions: jest.Mocked<TransactionRepositoryPort> = {
    createPending: jest.fn(),
    claimPending: jest.fn(),
    findByAttemptKeyDigest: jest.fn(),
    attachGatewayTransactionId: jest.fn(),
    recordPendingReason: jest.fn(),
    findByIdWithDetails: jest.fn().mockResolvedValue(basePendingOrder),
    findByGatewayTransactionId: jest.fn(),
    findByReferenceWithDetails: jest.fn(),
    settleApprovedAtomically: jest.fn(),
    markTerminalNonApproved: jest.fn(),
  };

  const gateway: jest.Mocked<PaymentGatewayPort> = {
    getAcceptanceTokens: jest.fn(),
    createCardTransaction: jest.fn(),
    getTransactionStatus: jest.fn(),
  };

  const settle = {
    execute: jest.fn(),
  } as unknown as jest.Mocked<SettleTransactionUseCase>;

  const useCase = new GetTransactionStatusUseCase(
    transactions,
    gateway,
    settle,
  );

  return { transactions, gateway, settle, useCase };
}

describe('GetTransactionStatusUseCase', () => {
  it('returns TransactionNotFoundError for invalid UUID format without querying repository', async () => {
    const { transactions, gateway, useCase } = createDeps();

    const result = await useCase.execute('not-a-uuid');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(TransactionNotFoundError);
    }
    expect(transactions.findByIdWithDetails).not.toHaveBeenCalled();
    expect(gateway.getTransactionStatus).not.toHaveBeenCalled();
  });

  it('returns TransactionNotFoundError when transaction is not found', async () => {
    const { transactions, gateway, useCase } = createDeps();
    transactions.findByIdWithDetails.mockResolvedValue(null);

    const result = await useCase.execute(validTransactionId);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(TransactionNotFoundError);
    }
    expect(gateway.getTransactionStatus).not.toHaveBeenCalled();
  });

  it('returns persisted order directly when status is not PENDING or gatewayTransactionId is absent', async () => {
    const { transactions, gateway, useCase } = createDeps();
    const approvedOrder: CheckoutResultDto = {
      ...basePendingOrder,
      status: 'APPROVED',
    };
    transactions.findByIdWithDetails.mockResolvedValueOnce(approvedOrder);

    const r1 = await useCase.execute(validTransactionId);
    expect(r1).toEqual(ok(approvedOrder));
    expect(gateway.getTransactionStatus).not.toHaveBeenCalled();

    const pendingNoGatewayId: CheckoutResultDto = {
      ...basePendingOrder,
      gatewayTransactionId: null,
    };
    transactions.findByIdWithDetails.mockResolvedValueOnce(pendingNoGatewayId);

    const r2 = await useCase.execute(validTransactionId);
    expect(r2).toEqual(ok(pendingNoGatewayId));
    expect(gateway.getTransactionStatus).not.toHaveBeenCalled();
  });

  it('returns ok(order) when gateway throws PaymentGatewayUnavailableError', async () => {
    const { gateway, settle, useCase } = createDeps();
    gateway.getTransactionStatus.mockRejectedValue(
      new PaymentGatewayUnavailableError('Gateway timeout'),
    );

    const result = await useCase.execute(validTransactionId);

    expect(result).toEqual(ok(basePendingOrder));
    expect(settle.execute).not.toHaveBeenCalled();
  });

  it('returns err(PaymentGatewayUnavailableError) when gateway throws an unexpected error', async () => {
    const { gateway, settle, useCase } = createDeps();
    gateway.getTransactionStatus.mockRejectedValue(new Error('ECONNRESET'));

    const result = await useCase.execute(validTransactionId);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(PaymentGatewayUnavailableError);
    }
    expect(settle.execute).not.toHaveBeenCalled();
  });

  it('returns err(PaymentGatewayUnavailableError) when gateway payment details do not match persisted order', async () => {
    const { gateway, settle, useCase } = createDeps();
    gateway.getTransactionStatus.mockResolvedValue({
      gatewayTransactionId,
      reference: 'WRONG-REFERENCE',
      currency: 'COP',
      amountInCents: basePendingOrder.totalAmountCents,
      status: 'APPROVED',
    });

    const result = await useCase.execute(validTransactionId);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(PaymentGatewayUnavailableError);
    }
    expect(settle.execute).not.toHaveBeenCalled();
  });

  it.each([
    { status: 'APPROVED' as const, expectedMessage: null },
    { status: 'PENDING' as const, expectedMessage: null },
    { status: 'DECLINED' as const, expectedMessage: 'DECLINED' },
    { status: 'ERROR' as const, expectedMessage: 'ERROR' },
  ])(
    'delegates matching gateway status $status to SettleTransactionUseCase with statusMessage=$expectedMessage',
    async ({ status, expectedMessage }) => {
      const { gateway, settle, useCase } = createDeps();
      const settledOrder: CheckoutResultDto = {
        ...basePendingOrder,
        status,
        statusMessage: expectedMessage,
      };
      gateway.getTransactionStatus.mockResolvedValue({
        gatewayTransactionId,
        reference: basePendingOrder.reference,
        currency: 'COP',
        amountInCents: basePendingOrder.totalAmountCents,
        status,
      });
      settle.execute.mockResolvedValue(ok(settledOrder));

      const result = await useCase.execute(validTransactionId);

      expect(result).toEqual(ok(settledOrder));
      expect(settle.execute).toHaveBeenCalledWith({
        transactionId: validTransactionId,
        status,
        statusMessage: expectedMessage,
      });
    },
  );

  it('returns DomainError as-is and wraps unknown repository errors in DatabaseUnavailableError', async () => {
    const { transactions, useCase } = createDeps();
    const domainErr = new TransactionNotFoundError('Explicit domain failure');
    transactions.findByIdWithDetails.mockRejectedValueOnce(domainErr);

    const r1 = await useCase.execute(validTransactionId);
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.error).toBe(domainErr);
    }

    transactions.findByIdWithDetails.mockRejectedValueOnce(
      new Error('DB connection lost'),
    );
    const r2 = await useCase.execute(validTransactionId);
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.error).toBeInstanceOf(DatabaseUnavailableError);
    }
  });
});
