import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BASE_FEE_CENTS,
  FREE_SHIPPING_THRESHOLD_CENTS,
  SHIPPING_FEE_CENTS,
  type ProductDto,
} from '@raiz-viva/shared';
import {
  CART_STORAGE_KEY,
  loadPersistedCart,
  savePersistedCart,
} from '@/store/cart-persistence';
import { createAppStore } from '@/store';
import { fetchCatalog } from './catalog.slice';
import {
  addToCart,
  clearCart,
  dismissAdjustmentNotices,
  reconcileWithCatalog,
  removeFromCart,
  restoreItem,
  selectCartAdjustmentNotices,
  selectCartCount,
  selectCartPricing,
  selectCartQuantityByProductId,
  selectHydratedCartItems,
  updateQuantity,
} from './cart.slice';

const PRODUCT_ASHWAGANDHA: ProductDto = {
  id: 'prod-1',
  slug: 'ashwagandha-ksm66',
  name: 'Ashwagandha KSM-66 Orgánica',
  description: 'Extracto estandarizado de raíz.',
  category: 'Adaptógenos',
  certifications: ['Orgánico USDA'],
  activeIngredients: 'Withania somnifera 600mg',
  dosage: '1 cápsula al día',
  batchNumber: 'Lote RV-2026-01',
  presentation: '60 cápsulas',
  imageUrl: '/images/products/ashwagandha-ksm66.svg',
  priceCents: 8_900_000, // $89.000 COP
  stock: 5,
};

const PRODUCT_MATCHA: ProductDto = {
  id: 'prod-2',
  slug: 'te-matcha-ceremonial',
  name: 'Té Matcha Ceremonial Uji',
  description: 'Polvo fino de hojas jóvenes.',
  category: 'Infusiones & Té',
  certifications: ['Orgánico USDA'],
  activeIngredients: 'Camellia sinensis',
  dosage: '1 cucharadita',
  batchNumber: 'Lote RV-2026-02',
  presentation: 'Lata 50g',
  imageUrl: '/images/products/te-matcha-ceremonial.svg',
  priceCents: 6_400_000, // $64.000 COP
  stock: 2,
};

const PRODUCT_OUT_OF_STOCK: ProductDto = {
  id: 'prod-3',
  slug: 'reishi-extracto',
  name: 'Extracto de Reishi',
  description: 'Hongo adaptógeno.',
  category: 'Adaptógenos',
  certifications: ['Vegano'],
  activeIngredients: 'Ganoderma lucidum',
  dosage: '1 gotero',
  batchNumber: 'Lote RV-2026-03',
  presentation: 'Frasco 30ml',
  imageUrl: '/images/products/reishi-extracto.svg',
  priceCents: 7_200_000,
  stock: 0,
};

describe('cart-persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists only minimal { productId, quantity } intent to raiz_viva_cart_v1', () => {
    savePersistedCart([{ productId: 'prod-1', quantity: 2 }]);
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw as string);
    expect(parsed).toEqual([{ productId: 'prod-1', quantity: 2 }]);
    expect(raw).not.toContain('priceCents');
    expect(raw).not.toContain('name');
  });

  it('safely recovers with [] on malformed JSON or invalid entries', () => {
    window.localStorage.setItem(CART_STORAGE_KEY, '{not-valid-json');
    expect(loadPersistedCart()).toEqual([]);

    window.localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify([
        { productId: 'prod-1', quantity: 2, priceCents: 100, name: 'Tampered' },
        { productId: '', quantity: 1 },
        { productId: 'prod-bad', quantity: 0 },
        { productId: 'prod-float', quantity: 1.5 },
        null,
      ]),
    );
    expect(loadPersistedCart()).toEqual([{ productId: 'prod-1', quantity: 2 }]);
  });

  it('merges duplicate productId entries on loadPersistedCart and handles non-array JSON', () => {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ productId: 'prod-1' }));
    expect(loadPersistedCart()).toEqual([]);

    window.localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify([
        { productId: 'prod-1', quantity: 2 },
        { productId: 'prod-2', quantity: 1 },
        { productId: 'prod-1', quantity: 3 },
      ]),
    );
    expect(loadPersistedCart()).toEqual([
      { productId: 'prod-1', quantity: 5 },
      { productId: 'prod-2', quantity: 1 },
    ]);
  });

  it('degrades gracefully when localStorage throws quota or security errors on read/write', () => {
    const getItemSpy = vi
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('SecurityError');
      });
    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

    try {
      expect(loadPersistedCart()).toEqual([]);
      expect(() => savePersistedCart([{ productId: 'prod-1', quantity: 2 }])).not.toThrow();
    } finally {
      getItemSpy.mockRestore();
      setItemSpy.mockRestore();
    }
  });
});

describe('cartSlice and store listenerMiddleware', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('handles add, increment, decrement, remove, undo restore, out-of-stock rejection, and stock capping', () => {
    const store = createAppStore([]);

    // Rejects out-of-stock add
    store.dispatch(addToCart({ productId: 'prod-3', quantity: 1, maxStock: 0 }));
    expect(selectCartCount(store.getState())).toBe(0);

    // Adds item and caps strictly at maxStock
    store.dispatch(addToCart({ productId: 'prod-1', quantity: 3, maxStock: 5 }));
    store.dispatch(addToCart({ productId: 'prod-1', quantity: 4, maxStock: 5 }));
    expect(selectCartQuantityByProductId(store.getState(), 'prod-1')).toBe(5);
    expect(selectCartCount(store.getState())).toBe(5);

    // Updates quantity capped at maxStock
    store.dispatch(updateQuantity({ productId: 'prod-1', quantity: 2, maxStock: 5 }));
    expect(selectCartQuantityByProductId(store.getState(), 'prod-1')).toBe(2);

    // Removes item when updated to <= 0
    store.dispatch(updateQuantity({ productId: 'prod-1', quantity: 0, maxStock: 5 }));
    expect(selectCartCount(store.getState())).toBe(0);

    // Re-adds, removes explicitly, and restores via undo capped at maxStock
    store.dispatch(addToCart({ productId: 'prod-2', quantity: 2, maxStock: 2 }));
    store.dispatch(removeFromCart('prod-2'));
    expect(selectCartCount(store.getState())).toBe(0);

    store.dispatch(restoreItem({ productId: 'prod-2', quantity: 10, maxStock: 2 }));
    expect(selectCartQuantityByProductId(store.getState(), 'prod-2')).toBe(2);

    // Persists strictly minimal intent via listenerMiddleware
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    expect(JSON.parse(raw as string)).toEqual([{ productId: 'prod-2', quantity: 2 }]);
    expect(raw).not.toContain('priceCents');
    expect(raw).not.toContain('name');

    store.dispatch(clearCart());
    expect(selectCartCount(store.getState())).toBe(0);
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) as string)).toEqual([]);
  });

  it('reconciles persisted cart automatically on fetchCatalog.fulfilled with exact UI-SPEC notices', () => {
    const store = createAppStore([
      { productId: 'prod-2', quantity: 5 }, // exceeds live stock of 2 -> clamped
      { productId: 'prod-3', quantity: 1 }, // live stock is 0 -> removed
      { productId: 'unknown-id', quantity: 1 }, // unknown -> removed
    ]);

    store.dispatch(
      fetchCatalog.fulfilled(
        [PRODUCT_ASHWAGANDHA, PRODUCT_MATCHA, PRODUCT_OUT_OF_STOCK],
        'req-1',
        undefined,
      ),
    );

    expect(store.getState().cart.items).toEqual([{ productId: 'prod-2', quantity: 2 }]);

    const notices = selectCartAdjustmentNotices(store.getState());
    expect(notices).toHaveLength(3);
    expect(notices[0]).toMatchObject({
      productId: 'prod-2',
      kind: 'clamped',
      message: 'Ajustamos la cantidad de Té Matcha Ceremonial Uji al inventario disponible (2 uds.).',
    });
    expect(notices[1]).toMatchObject({
      productId: 'prod-3',
      kind: 'removed',
      message: 'Retiramos Extracto de Reishi porque se agotó en inventario.',
    });
    expect(notices[2]).toMatchObject({
      productId: 'unknown-id',
      kind: 'removed',
    });

    // Persisted cart is updated to reconciled quantities
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) as string)).toEqual([
      { productId: 'prod-2', quantity: 2 },
    ]);

    store.dispatch(dismissAdjustmentNotices());
    expect(selectCartAdjustmentNotices(store.getState())).toEqual([]);
  });

  it('computes COP pricing below and at/above the $150.000 COP free-shipping threshold', () => {
    const store = createAppStore([]);
    store.dispatch(
      fetchCatalog.fulfilled(
        [PRODUCT_ASHWAGANDHA, PRODUCT_MATCHA, PRODUCT_OUT_OF_STOCK],
        'req-2',
        undefined,
      ),
    );

    // Empty cart
    expect(selectCartPricing(store.getState())).toEqual({
      subtotalCents: 0,
      baseFeeCents: 0,
      shippingCents: 0,
      totalCents: 0,
      remainingForFreeShippingCents: FREE_SHIPPING_THRESHOLD_CENTS,
      qualifiesForFreeShipping: false,
    });

    // Below threshold: 1x Ashwagandha ($89.000 COP)
    store.dispatch(addToCart({ productId: 'prod-1', quantity: 1, maxStock: 5 }));
    const hydratedBelow = selectHydratedCartItems(store.getState());
    expect(hydratedBelow).toHaveLength(1);
    expect(hydratedBelow[0].lineSubtotalCents).toBe(8_900_000);

    expect(selectCartPricing(store.getState())).toEqual({
      subtotalCents: 8_900_000,
      baseFeeCents: BASE_FEE_CENTS,
      shippingCents: SHIPPING_FEE_CENTS,
      totalCents: 8_900_000 + BASE_FEE_CENTS + SHIPPING_FEE_CENTS,
      remainingForFreeShippingCents: FREE_SHIPPING_THRESHOLD_CENTS - 8_900_000,
      qualifiesForFreeShipping: false,
    });

    // Above threshold: add 1x Matcha ($64.000 COP) -> subtotal $153.000 COP >= $150.000 COP
    store.dispatch(addToCart({ productId: 'prod-2', quantity: 1, maxStock: 2 }));
    expect(selectCartPricing(store.getState())).toEqual({
      subtotalCents: 15_300_000,
      baseFeeCents: BASE_FEE_CENTS,
      shippingCents: 0,
      totalCents: 15_300_000 + BASE_FEE_CENTS,
      remainingForFreeShippingCents: 0,
      qualifiesForFreeShipping: true,
    });
  });

  it('reconcileWithCatalog can also be dispatched directly', () => {
    const store = createAppStore([{ productId: 'prod-1', quantity: 2 }]);
    store.dispatch(reconcileWithCatalog([PRODUCT_ASHWAGANDHA]));
    expect(store.getState().cart.items).toEqual([{ productId: 'prod-1', quantity: 2 }]);
    expect(selectCartAdjustmentNotices(store.getState())).toEqual([]);
  });
});
