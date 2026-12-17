export type DomainErrorCode =
  | 'INSUFFICIENT_STOCK'
  | 'IDEMPOTENCY_CONFLICT'
  | 'PRODUCT_NOT_FOUND'
  | 'TRANSACTION_NOT_FOUND'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_GATEWAY_UNAVAILABLE'
  | 'GATEWAY_TIMEOUT'
  | 'INVALID_WEBHOOK_SIGNATURE'
  | 'VALIDATION_ERROR'
  | 'DATABASE_UNAVAILABLE'
  | 'INTERNAL_SERVER_ERROR';

export interface ApiErrorEnvelope {
  statusCode: number;
  code: DomainErrorCode;
  message: string;
  details?: unknown;
  timestamp: string;
  path: string;
}
