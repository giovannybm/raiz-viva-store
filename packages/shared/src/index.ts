export {
  CURRENCY,
  BASE_FEE_CENTS,
  SHIPPING_FEE_CENTS,
  FREE_SHIPPING_THRESHOLD_CENTS,
  PRICES_INCLUDE_IVA,
  calculateShippingCents,
  calculateOrderTotalCents,
} from './constants/pricing.constants.js';

export { TransactionStatus } from './enums/transaction-status.enum.js';
export {
  PRODUCT_CATEGORIES,
  type ProductCategory,
} from './enums/product-category.enum.js';

export type {
  DomainErrorCode,
  ApiErrorEnvelope,
} from './contracts/api-error.contract.js';
export type { HealthResponseDto } from './contracts/health.contract.js';
export type {
  ProductDto,
  ProductListResponseDto,
} from './contracts/product.contract.js';
