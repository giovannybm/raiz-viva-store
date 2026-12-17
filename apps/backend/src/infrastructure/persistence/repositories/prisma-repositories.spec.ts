import {
  PaymentGatewayUnavailableError,
  TransactionNotFoundError,
} from '../../../domain/errors/domain.error';
import { Prisma } from '../../../generated/prisma/client';
import type { PrismaService } from '../prisma.service';
import { PrismaProductRepository } from './prisma-product.repository';
import { PrismaTransactionRepository } from './prisma-transaction.repository';

const now = new Date('2026-01-01T00:00:00.000Z');

function createPrismaKnownError(
  code: string,
  meta?: Record<string, unknown>,
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(`Prisma error ${code}`, {
    code,
    clientVersion: '7.10.1',
    meta,
  });
}

function createFakeTransactionRecord() {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    reference: 'RV-REPO-001',
    gatewayTransactionId: 'gw-tx-100',
    attemptKeyDigest: 'digest-123',
    requestFingerprint: 'fp-123',
    status: 'PENDING' as const,
    statusMessage: null,
    currency: 'COP',
    subtotalCents: 1_000_000,
    baseFeeCents: 300_000,
    shippingFeeCents: 1_200_000,
    totalAmountCents: 2_500_000,
    createdAt: now,
    updatedAt: now,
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
      status: 'PENDING' as const,
    },
    items: [
      {
        productId: '22222222-2222-4222-8222-222222222222',
        quantity: 1,
        unitPriceCents: 1_000_000,
        lineTotalCents: 1_000_000,
        product: {
          name: 'Test Extract',
          slug: 'test-extract',
        },
      },
    ],
  };
}

const claimInput = {
  reference: 'RV-REPO-001',
  attemptKeyDigest: 'digest-123',
  requestFingerprint: 'fp-123',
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
  },
  items: [
    {
      productId: '22222222-2222-4222-8222-222222222222',
      quantity: 1,
      unitPriceCents: 1_000_000,
    },
  ],
};

describe('PrismaProductRepository', () => {
  it('returns [] for findManyByIds([]) without querying Prisma', async () => {
    const findMany = jest.fn();
    const prisma = { product: { findMany } } as unknown as PrismaService;
    const repo = new PrismaProductRepository(prisma);

    const result = await repo.findManyByIds([]);

    expect(result).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('returns null for findById and findBySlug when product does not exist', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const prisma = { product: { findUnique } } as unknown as PrismaService;
    const repo = new PrismaProductRepository(prisma);

    expect(await repo.findById('missing-id')).toBeNull();
    expect(await repo.findBySlug('missing-slug')).toBeNull();
    expect(findUnique).toHaveBeenCalledTimes(2);
  });
});

describe('PrismaTransactionRepository', () => {
  function createMockPrisma() {
    const tx = {
      customer: { create: jest.fn() },
      delivery: { create: jest.fn(), update: jest.fn() },
      transaction: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      product: { updateMany: jest.fn() },
      paymentReconciliationCase: { create: jest.fn() },
      $executeRaw: jest.fn(),
    };

    const prisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) =>
        cb(tx),
      ),
      transaction: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };

    return {
      tx,
      prisma,
      repo: new PrismaTransactionRepository(prisma as unknown as PrismaService),
    };
  }

  describe('claimPending & isAttemptKeyUniqueViolation shapes', () => {
    it.each([
      {
        label: 'meta.target array with attempt_key_digest',
        meta: { target: ['attempt_key_digest'] },
      },
      {
        label: 'meta.target array with attemptKeyDigest',
        meta: { target: ['attemptKeyDigest'] },
      },
      {
        label: 'meta.target string with unique index name',
        meta: { target: 'transactions_attempt_key_digest_key' },
      },
      {
        label: 'meta.target string with camelCase field',
        meta: { target: 'attemptKeyDigest' },
      },
      {
        label: 'driverAdapterError.cause.constraint.fields',
        meta: {
          driverAdapterError: {
            cause: { constraint: { fields: ['attempt_key_digest'] } },
          },
        },
      },
      {
        label: 'driverAdapterError.cause.constraint.name',
        meta: {
          driverAdapterError: {
            cause: {
              constraint: { name: 'transactions_attempt_key_digest_key' },
            },
          },
        },
      },
      {
        label: 'driverAdapterError.cause.originalMessage',
        meta: {
          driverAdapterError: {
            cause: {
              originalMessage:
                'duplicate key value violates unique constraint "transactions_attempt_key_digest_key"',
            },
          },
        },
      },
    ])(
      'recovers EXISTING attempt when P2002 matches via $label',
      async ({ meta }) => {
        const { prisma, repo } = createMockPrisma();
        prisma.$transaction.mockRejectedValueOnce(
          createPrismaKnownError('P2002', meta),
        );
        prisma.transaction.findUnique.mockResolvedValueOnce(
          createFakeTransactionRecord(),
        );

        const result = await repo.claimPending(claimInput);

        expect(result.outcome).toBe('EXISTING');
        if (result.outcome === 'EXISTING') {
          expect(result.requestFingerprint).toBe('fp-123');
          expect(result.transaction.reference).toBe('RV-REPO-001');
        }
      },
    );

    it('rethrows P2002 when matching winner is not found after rollback', async () => {
      const { prisma, repo } = createMockPrisma();
      const err = createPrismaKnownError('P2002', {
        target: ['attempt_key_digest'],
      });
      prisma.$transaction.mockRejectedValueOnce(err);
      prisma.transaction.findUnique.mockResolvedValueOnce(null);

      await expect(repo.claimPending(claimInput)).rejects.toBe(err);
    });

    it.each([
      { label: 'non-Prisma Error', error: new Error('network error') },
      {
        label: 'non-P2002 Prisma error',
        error: createPrismaKnownError('P2003', { target: ['attempt_key_digest'] }),
      },
      {
        label: 'P2002 without meta',
        error: createPrismaKnownError('P2002', undefined),
      },
      {
        label: 'P2002 with unrelated constraint',
        error: createPrismaKnownError('P2002', {
          driverAdapterError: { cause: {} },
        }),
      },
    ])('rethrows immediately for $label', async ({ error }) => {
      const { prisma, repo } = createMockPrisma();
      prisma.$transaction.mockRejectedValueOnce(error);

      await expect(repo.claimPending(claimInput)).rejects.toBe(error);
      expect(prisma.transaction.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('attachGatewayTransactionId', () => {
    it('throws TransactionNotFoundError on P2025 when transaction does not exist', async () => {
      const { prisma, repo } = createMockPrisma();
      prisma.transaction.update.mockRejectedValueOnce(
        createPrismaKnownError('P2025'),
      );
      prisma.transaction.findUnique.mockResolvedValueOnce(null);

      await expect(
        repo.attachGatewayTransactionId(
          '11111111-1111-4111-8111-111111111111',
          'gw-tx-1',
        ),
      ).rejects.toBeInstanceOf(TransactionNotFoundError);
    });

    it('throws PaymentGatewayUnavailableError on P2025 when transaction is already bound to another gateway ID', async () => {
      const { prisma, repo } = createMockPrisma();
      prisma.transaction.update.mockRejectedValueOnce(
        createPrismaKnownError('P2025'),
      );
      prisma.transaction.findUnique.mockResolvedValueOnce(
        createFakeTransactionRecord(),
      );

      await expect(
        repo.attachGatewayTransactionId(
          '11111111-1111-4111-8111-111111111111',
          'gw-tx-2',
        ),
      ).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    });

    it('throws PaymentGatewayUnavailableError on P2002 unique gateway ID collision', async () => {
      const { prisma, repo } = createMockPrisma();
      prisma.transaction.update.mockRejectedValueOnce(
        createPrismaKnownError('P2002'),
      );

      await expect(
        repo.attachGatewayTransactionId(
          '11111111-1111-4111-8111-111111111111',
          'gw-tx-dup',
        ),
      ).rejects.toBeInstanceOf(PaymentGatewayUnavailableError);
    });

    it('rethrows generic errors from attachGatewayTransactionId', async () => {
      const { prisma, repo } = createMockPrisma();
      const generic = new Error('unexpected write failure');
      prisma.transaction.update.mockRejectedValueOnce(generic);

      await expect(
        repo.attachGatewayTransactionId(
          '11111111-1111-4111-8111-111111111111',
          'gw-tx-3',
        ),
      ).rejects.toBe(generic);
    });
  });

  describe('withSettlementRetry & requireDetails', () => {
    it('retries P2034 serialization conflict and succeeds on subsequent attempt', async () => {
      const { tx, prisma, repo } = createMockPrisma();
      const record = createFakeTransactionRecord();
      tx.transaction.updateMany.mockResolvedValue({ count: 1 });
      tx.transaction.findUnique.mockResolvedValue(record);

      prisma.$transaction
        .mockRejectedValueOnce(createPrismaKnownError('P2034'))
        .mockImplementationOnce(async (cb: (client: typeof tx) => unknown) =>
          cb(tx),
        );

      const result = await repo.recordPendingReason(
        record.id,
        'POLLING_TIMEOUT',
      );

      expect(result.transactionId).toBe(record.id);
      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    });

    it('rethrows P2034 after exhausting all settlement retry attempts', async () => {
      const { prisma, repo } = createMockPrisma();
      const conflictError = createPrismaKnownError('P2034');
      prisma.$transaction.mockRejectedValue(conflictError);

      await expect(
        repo.recordPendingReason(
          '11111111-1111-4111-8111-111111111111',
          'POLLING_TIMEOUT',
        ),
      ).rejects.toBe(conflictError);
      expect(prisma.$transaction).toHaveBeenCalledTimes(3);
    });

    it('throws TransactionNotFoundError when requireDetails cannot find the transaction', async () => {
      const { tx, repo } = createMockPrisma();
      tx.transaction.updateMany.mockResolvedValue({ count: 0 });
      tx.transaction.findUnique.mockResolvedValue(null);

      await expect(
        repo.recordPendingReason(
          '11111111-1111-4111-8111-111111111111',
          'POLLING_TIMEOUT',
        ),
      ).rejects.toBeInstanceOf(TransactionNotFoundError);
    });
  });
});
