import type { DomainErrorCode } from '@raiz-viva/shared';

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly httpStatus: number;
  readonly details?: unknown;

  constructor(
    code: DomainErrorCode,
    httpStatus: number,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class InsufficientStockError extends DomainError {
  constructor(message = 'Insufficient stock for requested product', details?: unknown) {
    super('INSUFFICIENT_STOCK', 409, message, details);
  }
}

export class IdempotencyConflictError extends DomainError {
  constructor(
    message = 'Idempotency key has already been used with a different checkout request',
  ) {
    super('IDEMPOTENCY_CONFLICT', 409, message);
  }
}

export class ProductNotFoundError extends DomainError {
  constructor(message = 'Product not found', details?: unknown) {
    super('PRODUCT_NOT_FOUND', 404, message, details);
  }
}

export class TransactionNotFoundError extends DomainError {
  constructor(message = 'Transaction not found', details?: unknown) {
    super('TRANSACTION_NOT_FOUND', 404, message, details);
  }
}

export class PaymentFailedError extends DomainError {
  constructor(message = 'Payment could not be completed', details?: unknown) {
    super('PAYMENT_FAILED', 422, message, details);
  }
}

export class PaymentGatewayUnavailableError extends DomainError {
  constructor(
    message = 'Payment gateway is temporarily unavailable',
    details?: unknown,
  ) {
    super('PAYMENT_GATEWAY_UNAVAILABLE', 502, message, details);
  }
}

export class GatewayTimeoutError extends DomainError {
  constructor(
    message = 'Payment gateway request timed out',
    details?: unknown,
  ) {
    super('GATEWAY_TIMEOUT', 504, message, details);
  }
}

export class InvalidWebhookSignatureError extends DomainError {
  constructor(message = 'Invalid webhook event signature', details?: unknown) {
    super('INVALID_WEBHOOK_SIGNATURE', 401, message, details);
  }
}

export class DatabaseUnavailableError extends DomainError {
  constructor(message = 'Database service is unavailable', details?: unknown) {
    super('DATABASE_UNAVAILABLE', 503, message, details);
  }
}
