import {
  BASE_FEE_CENTS,
  CURRENCY,
  calculateShippingCents,
} from '@raiz-viva/shared';

export interface OrderTotals {
  readonly subtotalCents: number;
  readonly baseFeeCents: number;
  readonly shippingFeeCents: number;
  readonly totalAmountCents: number;
}

export class Money {
  readonly cents: number;
  readonly currency = CURRENCY;

  private constructor(cents: number) {
    this.cents = cents;
    Object.freeze(this);
  }

  static fromCents(cents: number): Money {
    if (!Number.isInteger(cents) || cents < 0) {
      throw new RangeError(
        `Money cents must be a non-negative integer, received: ${cents}`,
      );
    }
    return new Money(cents);
  }

  add(other: Money): Money {
    return Money.fromCents(this.cents + other.cents);
  }

  multiply(qty: number): Money {
    if (!Number.isInteger(qty) || qty < 0) {
      throw new RangeError(
        `Quantity must be a non-negative integer, received: ${qty}`,
      );
    }
    return Money.fromCents(this.cents * qty);
  }
}

export function calculateOrderTotals(subtotalCents: number): OrderTotals {
  const subtotal = Money.fromCents(subtotalCents);
  const baseFee = Money.fromCents(BASE_FEE_CENTS);
  const shippingFee = Money.fromCents(calculateShippingCents(subtotal.cents));
  const total = subtotal.add(baseFee).add(shippingFee);

  return {
    subtotalCents: subtotal.cents,
    baseFeeCents: baseFee.cents,
    shippingFeeCents: shippingFee.cents,
    totalAmountCents: total.cents,
  };
}
