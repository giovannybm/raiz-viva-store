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

export class ProductNotFoundError extends DomainError {
  constructor(message = 'Product not found', details?: unknown) {
    super('PRODUCT_NOT_FOUND', 404, message, details);
  }
}

export class PaymentFailedError extends DomainError {
  constructor(message = 'Payment could not be completed', details?: unknown) {
    super('PAYMENT_FAILED', 422, message, details);
  }
}

export class DatabaseUnavailableError extends DomainError {
  constructor(message = 'Database service is unavailable', details?: unknown) {
    super('DATABASE_UNAVAILABLE', 503, message, details);
  }
}
