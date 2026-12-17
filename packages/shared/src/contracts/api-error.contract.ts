export type DomainErrorCode =
  | 'INSUFFICIENT_STOCK'
  | 'PRODUCT_NOT_FOUND'
  | 'PAYMENT_FAILED'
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
