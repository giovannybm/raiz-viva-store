import type { TransactionStatus } from '@raiz-viva/shared';

interface GatewayAcceptancePolicy {
  acceptance_token: string;
  permalink: string;
}

export interface GatewayMerchantResponse {
  data: {
    presigned_acceptance: GatewayAcceptancePolicy;
    presigned_personal_data_auth: GatewayAcceptancePolicy;
  };
}

export interface GatewayTransactionPayload {
  acceptance_token: string;
  accept_personal_auth: string;
  amount_in_cents: number;
  currency: string;
  customer_email: string;
  reference: string;
  signature: string;
  payment_method: { type: 'CARD'; token: string; installments: number };
  customer_data: { full_name: string; phone_number: string };
  shipping_address: {
    address_line_1: string;
    city: string;
    region: string;
    country: string;
    phone_number: string;
    postal_code?: string;
  };
}

export interface GatewayTransactionResponse {
  data: {
    id: string;
    reference: string;
    amount_in_cents: number;
    currency: string;
    status: TransactionStatus;
  };
}
