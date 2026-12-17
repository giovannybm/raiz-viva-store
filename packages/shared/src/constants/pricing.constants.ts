export const CURRENCY = 'COP' as const;

export const BASE_FEE_CENTS = 300_000 as const;

export const SHIPPING_FEE_CENTS = 1_200_000 as const;

export const FREE_SHIPPING_THRESHOLD_CENTS = 15_000_000 as const;

export const PRICES_INCLUDE_IVA = true as const;

export function calculateShippingCents(subtotalCents: number): number {
  if (subtotalCents <= 0 || subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS) {
    return 0;
  }
  return SHIPPING_FEE_CENTS;
}
