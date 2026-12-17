import { Injectable } from '@nestjs/common';
import type { CheckoutResultDto } from '@raiz-viva/shared';
import { PaymentGatewayUnavailableError, TransactionNotFoundError } from '../../../domain/errors/domain.error';
import type {
  CheckoutAttemptRecord,
  ClaimPendingTransactionInput,
  ClaimPendingTransactionResult,
  CreatePendingTransactionInput,
  MarkTerminalNonApprovedInput,
  SettleApprovedInput,
  SettleApprovedResult,
  TransactionRepositoryPort,
} from '../../../domain/ports/transaction.repository.port';
import { Prisma } from '../../../generated/prisma/client';
import {
  mapPrismaTransactionToCheckoutResult,
  TRANSACTION_DETAILS_INCLUDE,
} from '../mappers/transaction.mapper';
import { PrismaService } from '../prisma.service';

const SETTLEMENT_ATTEMPTS = 3;
const COMPENSATION_PENDING_MESSAGE =
  'COMPENSATION_PENDING: Payment approved but stock was exhausted during final settlement; manual compensation is pending';
const ATTEMPT_KEY_UNIQUE_INDEX = 'transactions_attempt_key_digest_key';

function isAttemptKeyUniqueField(value: unknown): boolean {
  return value === 'attempt_key_digest' || value === 'attemptKeyDigest';
}

function isAttemptKeyUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const meta = error.meta as Record<string, unknown> | undefined;
  if (!meta) return false;

  const target = meta.target;
  if (Array.isArray(target)) {
    return target.length === 1 && isAttemptKeyUniqueField(target[0]);
  }
  if (typeof target === 'string') {
    return target === ATTEMPT_KEY_UNIQUE_INDEX || isAttemptKeyUniqueField(target);
  }

  const driverError = meta.driverAdapterError as {
    cause?: {
      constraint?: { fields?: unknown[]; name?: unknown };
      originalMessage?: unknown;
    };
  } | undefined;
  const constraint = driverError?.cause?.constraint;
  if (Array.isArray(constraint?.fields)) {
    return constraint.fields.length === 1 && isAttemptKeyUniqueField(constraint.fields[0]);
  }
  if (typeof constraint?.name === 'string') {
    return constraint.name === ATTEMPT_KEY_UNIQUE_INDEX;
  }
  if (typeof driverError?.cause?.originalMessage === 'string') {
    return driverError.cause.originalMessage.includes(`"${ATTEMPT_KEY_UNIQUE_INDEX}"`);
  }
  return false;
}

@Injectable()
export class PrismaTransactionRepository implements TransactionRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async createPending(
    input: CreatePendingTransactionInput,
  ): Promise<CheckoutResultDto> {
    return this.createPendingGraph(input);
  }

  async claimPending(
    input: ClaimPendingTransactionInput,
  ): Promise<ClaimPendingTransactionResult> {
    try {
      const transaction = await this.createPendingGraph(input);
      return { outcome: 'CLAIMED', transaction };
    } catch (error) {
      if (!isAttemptKeyUniqueViolation(error)) throw error;
      // The entire customer/delivery/transaction/items insert rolled back on P2002.
      // Read the committed winner outside the failed transaction.
      const existing = await this.findByAttemptKeyDigest(input.attemptKeyDigest);
      if (!existing) throw error;
      return {
        outcome: 'EXISTING',
        transaction: existing.transaction,
        requestFingerprint: existing.requestFingerprint,
      };
    }
  }

  async findByAttemptKeyDigest(
    attemptKeyDigest: string,
  ): Promise<CheckoutAttemptRecord | null> {
    const record = await this.prisma.transaction.findUnique({
      where: { attemptKeyDigest },
      include: TRANSACTION_DETAILS_INCLUDE,
    });
    if (!record) return null;
    return {
      transaction: mapPrismaTransactionToCheckoutResult(record),
      requestFingerprint: record.requestFingerprint,
    };
  }

  private async createPendingGraph(
    input: CreatePendingTransactionInput & {
      readonly attemptKeyDigest?: string;
      readonly requestFingerprint?: string;
    },
  ): Promise<CheckoutResultDto> {
    const { customer, delivery, items, ...amountsAndMetadata } = input;
    return this.prisma.$transaction(async (tx) => {
      const { id: customerId } = await tx.customer.create({
        data: customer,
        select: { id: true },
      });
      const { id: deliveryId } = await tx.delivery.create({
        data: { ...delivery, customerId, status: 'PENDING' },
        select: { id: true },
      });
      const record = await tx.transaction.create({
        data: {
          ...amountsAndMetadata,
          customerId,
          deliveryId,
          status: 'PENDING',
          items: {
            createMany: {
              data: items.map((item) => ({
                ...item,
                lineTotalCents: item.quantity * item.unitPriceCents,
              })),
            },
          },
        },
        include: TRANSACTION_DETAILS_INCLUDE,
      });
      return mapPrismaTransactionToCheckoutResult(record);
    });
  }

  async attachGatewayTransactionId(
    id: string,
    gatewayTransactionId: string,
  ): Promise<CheckoutResultDto> {
    try {
      const record = await this.prisma.transaction.update({
        // Once claimed, a gateway ID cannot be replaced by another writer.
        where: { id, OR: [{ gatewayTransactionId: null }, { gatewayTransactionId }] },
        data: { gatewayTransactionId },
        include: TRANSACTION_DETAILS_INCLUDE,
      });
      return mapPrismaTransactionToCheckoutResult(record);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        if (!await this.findByIdWithDetails(id)) throw this.notFound(id);
        throw new PaymentGatewayUnavailableError();
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new PaymentGatewayUnavailableError();
      }
      throw error;
    }
  }

  async recordPendingReason(
    id: string,
    statusMessage: string,
  ): Promise<CheckoutResultDto> {
    return this.withSettlementRetry(async (tx) => {
      await tx.transaction.updateMany({
        where: { id, status: 'PENDING', gatewayTransactionId: null },
        data: { statusMessage },
      });
      return this.requireDetails(tx, id);
    });
  }

  findByIdWithDetails(id: string): Promise<CheckoutResultDto | null> {
    return this.findDetails(this.prisma, { id });
  }

  findByGatewayTransactionId(
    gatewayTransactionId: string,
  ): Promise<CheckoutResultDto | null> {
    return this.findDetails(this.prisma, { gatewayTransactionId });
  }

  findByReferenceWithDetails(reference: string): Promise<CheckoutResultDto | null> {
    return this.findDetails(this.prisma, { reference });
  }

  async settleApprovedAtomically(
    input: SettleApprovedInput,
  ): Promise<SettleApprovedResult> {
    const { transactionId, gatewayTransactionId, statusMessage } = input;
    return this.withSettlementRetry(async (tx) => {
      const record = await tx.transaction.findUnique({
        where: { id: transactionId },
        include: { items: { orderBy: { productId: 'asc' } } },
      });
      if (!record) throw this.notFound(transactionId);

      const guarded = await tx.transaction.updateMany({
        where: { id: transactionId, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          statusMessage: statusMessage ?? null,
          ...(gatewayTransactionId ? { gatewayTransactionId } : {}),
        },
      });
      if (guarded.count === 0) {
        return {
          outcome: 'ALREADY_SETTLED',
          transaction: await this.requireDetails(tx, transactionId),
        };
      }

      // Establish a fixed savepoint after acquiring the PENDING row guard and
      // before any stock mutation so stock exhaustion rolls back inventory
      // changes while keeping the guard and case insert in one atomic commit.
      await tx.$executeRaw`SAVEPOINT settlement_stock_deduction`;

      let exhaustedProductId: string | null = null;
      // Acquire product row locks in the same ascending order for every cart.
      for (const item of record.items) {
        const updated = await tx.product.updateMany({
          where: { id: item.productId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (updated.count !== 1) {
          exhaustedProductId = item.productId;
          break;
        }
      }

      if (exhaustedProductId !== null) {
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT settlement_stock_deduction`;
        await tx.$executeRaw`RELEASE SAVEPOINT settlement_stock_deduction`;

        await tx.transaction.update({
          where: { id: transactionId },
          data: {
            status: 'ERROR',
            statusMessage: COMPENSATION_PENDING_MESSAGE,
            ...(gatewayTransactionId ? { gatewayTransactionId } : {}),
          },
        });
        await tx.delivery.update({
          where: { id: record.deliveryId },
          data: { status: 'CANCELLED' },
        });
        await tx.paymentReconciliationCase.create({
          data: {
            transactionId,
            reason: 'PAID_STOCK_EXHAUSTED',
            status: 'COMPENSATION_PENDING',
            exhaustedProductId,
          },
        });

        return {
          outcome: 'INSUFFICIENT_STOCK',
          productId: exhaustedProductId,
          transaction: await this.requireDetails(tx, transactionId),
        };
      }

      await tx.$executeRaw`RELEASE SAVEPOINT settlement_stock_deduction`;
      await tx.delivery.update({
        where: { id: record.deliveryId },
        data: { status: 'CONFIRMED' },
      });
      return {
        outcome: 'SETTLED',
        transaction: await this.requireDetails(tx, transactionId),
      };
    });
  }

  async markTerminalNonApproved(
    input: MarkTerminalNonApprovedInput,
  ): Promise<CheckoutResultDto> {
    return (await this.persistTerminalNonApproved(input)).transaction;
  }

  private persistTerminalNonApproved(input: MarkTerminalNonApprovedInput) {
    const { transactionId, status, gatewayTransactionId, statusMessage } = input;
    return this.withSettlementRetry(async (tx) => {
      const guarded = await tx.transaction.updateMany({
        where: { id: transactionId, status: 'PENDING' },
        data: {
          status,
          statusMessage: statusMessage ?? null,
          ...(gatewayTransactionId ? { gatewayTransactionId } : {}),
        },
      });
      if (guarded.count === 1) {
        const { deliveryId } = await tx.transaction.findUniqueOrThrow({
          where: { id: transactionId },
          select: { deliveryId: true },
        });
        await tx.delivery.update({
          where: { id: deliveryId },
          data: { status: 'CANCELLED' },
        });
      }
      return {
        changed: guarded.count === 1,
        transaction: await this.requireDetails(tx, transactionId),
      };
    });
  }

  private async findDetails(
    tx: Prisma.TransactionClient,
    where: Prisma.TransactionWhereUniqueInput,
  ): Promise<CheckoutResultDto | null> {
    const record = await tx.transaction.findUnique({
      where,
      include: TRANSACTION_DETAILS_INCLUDE,
    });
    return record ? mapPrismaTransactionToCheckoutResult(record) : null;
  }

  private async requireDetails(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<CheckoutResultDto> {
    const transaction = await this.findDetails(tx, { id });
    if (!transaction) throw this.notFound(id);
    return transaction;
  }

  private notFound(transactionId: string): TransactionNotFoundError {
    return new TransactionNotFoundError(undefined, { transactionId });
  }

  private async withSettlementRetry<T>(
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(action);
      } catch (error) {
        if (
          attempt >= SETTLEMENT_ATTEMPTS ||
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2034'
        ) {
          throw error;
        }
      }
    }
  }
}
