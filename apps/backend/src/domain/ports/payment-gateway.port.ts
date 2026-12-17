import type { AcceptanceTokensDto, TransactionStatus } from '@raiz-viva/shared';

export const PAYMENT_GATEWAY_PORT = Symbol('PAYMENT_GATEWAY_PORT');

export interface PaymentGatewayStatusResult {
  readonly gatewayTransactionId: string;
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly status: TransactionStatus;
}

export interface CreateGatewayShippingAddressInput {
  readonly addressLine1: string;
  readonly city: string;
  readonly department: string;
  readonly country: string;
  readonly phoneNumber: string;
  readonly postalCode?: string;
}

export interface CreateGatewayCardTransactionInput {
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly customerEmail: string;
  readonly customerFullName: string;
  readonly customerPhone: string;
  readonly shippingAddress: CreateGatewayShippingAddressInput;
  readonly cardToken: string;
  readonly installments: number;
  readonly acceptanceToken: string;
  readonly acceptPersonalAuth: string;
  readonly integritySignature: string;
}

export interface GatewayReadBudget {
  readonly deadlineMs: number;
  readonly now: () => number;
  readonly signal?: AbortSignal;
  readonly setTimeout?: (callback: () => void, ms: number) => unknown;
  readonly clearTimeout?: (handle: unknown) => void;
}

export interface PaymentGatewayPort {
  getAcceptanceTokens(): Promise<AcceptanceTokensDto>;
  createCardTransaction(
    input: CreateGatewayCardTransactionInput,
  ): Promise<PaymentGatewayStatusResult>;
  getTransactionStatus(
    gatewayTransactionId: string,
    budget?: GatewayReadBudget,
  ): Promise<PaymentGatewayStatusResult>;
}
