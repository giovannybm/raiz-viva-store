import type {
  CheckoutResultDto,
  CustomerInputDto,
  DeliveryInputDto,
  TransactionStatus,
} from '@raiz-viva/shared';

export const TRANSACTION_REPOSITORY_PORT = Symbol(
  'TRANSACTION_REPOSITORY_PORT',
);

export interface TransactionRecord {
  readonly id: string;
  readonly reference: string;
  readonly status: TransactionStatus;
  readonly totalAmountCents: number;
  readonly gatewayTransactionId: string | null;
}

export interface CreatePendingTransactionItemInput {
  readonly productId: string;
  readonly quantity: number;
  readonly unitPriceCents: number;
}

export interface CreatePendingTransactionInput {
  readonly reference: string;
  readonly currency: string;
  readonly subtotalCents: number;
  readonly baseFeeCents: number;
  readonly shippingFeeCents: number;
  readonly totalAmountCents: number;
  readonly customer: CustomerInputDto;
  readonly delivery: DeliveryInputDto;
  readonly items: readonly CreatePendingTransactionItemInput[];
}

export interface ClaimPendingTransactionInput extends CreatePendingTransactionInput {
  readonly attemptKeyDigest: string;
  readonly requestFingerprint: string;
}

export interface CheckoutAttemptRecord {
  readonly transaction: CheckoutResultDto;
  readonly requestFingerprint: string | null;
}

export type ClaimPendingTransactionResult =
  | {
      readonly outcome: 'CLAIMED';
      readonly transaction: CheckoutResultDto;
    }
  | {
      readonly outcome: 'EXISTING';
      readonly transaction: CheckoutResultDto;
      readonly requestFingerprint: string | null;
    };

export interface SettleApprovedInput {
  readonly transactionId: string;
  readonly gatewayTransactionId?: string;
  readonly statusMessage?: string | null;
}

export type SettleApprovedResult =
  | {
      readonly outcome: 'SETTLED' | 'ALREADY_SETTLED';
      readonly transaction: CheckoutResultDto;
    }
  | {
      readonly outcome: 'INSUFFICIENT_STOCK';
      readonly productId: string;
      readonly transaction: CheckoutResultDto;
    };

export interface MarkTerminalNonApprovedInput {
  readonly transactionId: string;
  readonly status: Exclude<TransactionStatus, 'PENDING' | 'APPROVED'>;
  readonly gatewayTransactionId?: string;
  readonly statusMessage?: string | null;
}

export interface TransactionRepositoryPort {
  createPending(
    input: CreatePendingTransactionInput,
  ): Promise<CheckoutResultDto>;
  claimPending(
    input: ClaimPendingTransactionInput,
  ): Promise<ClaimPendingTransactionResult>;
  findByAttemptKeyDigest(
    attemptKeyDigest: string,
  ): Promise<CheckoutAttemptRecord | null>;
  attachGatewayTransactionId(
    id: string,
    gatewayTransactionId: string,
  ): Promise<CheckoutResultDto>;
  recordPendingReason(
    id: string,
    statusMessage: string,
  ): Promise<CheckoutResultDto>;
  findByIdWithDetails(id: string): Promise<CheckoutResultDto | null>;
  findByGatewayTransactionId(
    gatewayTransactionId: string,
  ): Promise<CheckoutResultDto | null>;
  findByReferenceWithDetails(
    reference: string,
  ): Promise<CheckoutResultDto | null>;
  settleApprovedAtomically(
    input: SettleApprovedInput,
  ): Promise<SettleApprovedResult>;
  markTerminalNonApproved(
    input: MarkTerminalNonApprovedInput,
  ): Promise<CheckoutResultDto>;
}
