import type { TransactionStatus } from '@raiz-viva/shared';

export const TRANSACTION_REPOSITORY_PORT = Symbol('TRANSACTION_REPOSITORY_PORT');

export interface TransactionRecord {
  readonly id: string;
  readonly reference: string;
  readonly status: TransactionStatus;
  readonly totalAmountCents: number;
  readonly gatewayTransactionId: string | null;
}

export interface TransactionRepositoryPort {
  findById(id: string): Promise<TransactionRecord | null>;
  findByReference(reference: string): Promise<TransactionRecord | null>;
  updateStatus(
    id: string,
    status: TransactionStatus,
    gatewayTransactionId?: string,
  ): Promise<TransactionRecord>;
}
