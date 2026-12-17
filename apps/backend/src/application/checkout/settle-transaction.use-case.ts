import { Inject, Injectable } from '@nestjs/common';
import type { CheckoutResultDto, TransactionStatus } from '@raiz-viva/shared';
import { err, ok, type Result } from '../../domain/common/result';
import {
  DatabaseUnavailableError,
  DomainError,
  InsufficientStockError,
  TransactionNotFoundError,
} from '../../domain/errors/domain.error';
import {
  TRANSACTION_REPOSITORY_PORT,
  type TransactionRepositoryPort,
} from '../../domain/ports/transaction.repository.port';

interface SettleTransactionInput {
  transactionId: string;
  status: TransactionStatus;
  gatewayTransactionId?: string;
  statusMessage?: string | null;
}

@Injectable()
export class SettleTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY_PORT)
    private readonly transactionRepo: TransactionRepositoryPort,
  ) {}

  async execute({
    transactionId,
    status,
    gatewayTransactionId,
    statusMessage,
  }: SettleTransactionInput): Promise<Result<CheckoutResultDto, DomainError>> {
    try {
      if (status === 'PENDING') {
        const transaction = await this.transactionRepo.findByIdWithDetails(transactionId);
        return transaction
          ? ok(transaction)
          : err(new TransactionNotFoundError(undefined, { transactionId }));
      }

      const input = { transactionId, gatewayTransactionId, statusMessage };
      if (status === 'APPROVED') {
        const result = await this.transactionRepo.settleApprovedAtomically(input);
        if (result.outcome === 'INSUFFICIENT_STOCK') {
          return err(new InsufficientStockError(
            'Payment was approved but inventory was exhausted during final settlement; manual compensation is pending',
            {
              productId: result.productId,
              transactionId,
              compensationStatus: 'COMPENSATION_PENDING',
            },
          ));
        }
        return ok(result.transaction);
      }

      return ok(await this.transactionRepo.markTerminalNonApproved({ ...input, status }));
    } catch (error) {
      return err(error instanceof DomainError ? error : new DatabaseUnavailableError());
    }
  }
}
