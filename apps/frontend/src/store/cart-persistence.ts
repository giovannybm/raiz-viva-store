export const CART_STORAGE_KEY = 'raiz_viva_cart_v1' as const;

export interface CartIntentItem {
  productId: string;
  quantity: number;
}

function isValidCartIntentEntry(value: unknown): value is CartIntentItem {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.productId === 'string' &&
    candidate.productId.length > 0 &&
    typeof candidate.quantity === 'number' &&
    Number.isInteger(candidate.quantity) &&
    candidate.quantity > 0
  );
}

/**
 * Reads minimal cart intent from localStorage (raiz_viva_cart_v1).
 * Strips any extra tampered properties and falls back safely to [] on malformed JSON
 * or unavailable browser storage (per D-08, T-02-04).
 */
export function loadPersistedCart(): CartIntentItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    const deduped = new Map<string, number>();
    for (const entry of parsed) {
      if (isValidCartIntentEntry(entry)) {
        const previous = deduped.get(entry.productId) ?? 0;
        deduped.set(entry.productId, previous + entry.quantity);
      }
    }

    return Array.from(deduped.entries()).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));
  } catch {
    return [];
  }
}

/**
 * Persists strictly minimal { productId, quantity } entries to localStorage.
 * Never persists prices, product names, or stock snapshots (per D-08, T-02-04).
 */
export function savePersistedCart(items: CartIntentItem[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    const minimal: CartIntentItem[] = items
      .filter(
        (item) =>
          typeof item.productId === 'string' &&
          item.productId.length > 0 &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0,
      )
      .map(({ productId, quantity }) => ({ productId, quantity }));

    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(minimal));
  } catch {
    // Ignore storage quota or private-mode security errors
  }
}
