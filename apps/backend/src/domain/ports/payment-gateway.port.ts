import type { TransactionStatus } from '@raiz-viva/shared';

export const PAYMENT_GATEWAY_PORT = Symbol('PAYMENT_GATEWAY_PORT');

export interface PaymentGatewayStatusResult {
  readonly gatewayTransactionId: string;
  readonly status: TransactionStatus;
  readonly statusMessage?: string;
}

export interface PaymentGatewayPort {
  getTransactionStatus(
    gatewayTransactionId: string,
  ): Promise<PaymentGatewayStatusResult>;
}
