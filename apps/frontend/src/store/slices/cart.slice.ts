import {
  createSelector,
  createSlice,
  type PayloadAction,
} from '@reduxjs/toolkit';
import {
  BASE_FEE_CENTS,
  FREE_SHIPPING_THRESHOLD_CENTS,
  calculateOrderTotalCents,
  calculateShippingCents,
  type ProductDto,
} from '@raiz-viva/shared';
import type { CartIntentItem } from '@/store/cart-persistence';
import { selectCatalogItems, type CatalogState } from './catalog.slice';

export interface CartAdjustmentNotice {
  id: string;
  productId: string;
  productName: string;
  kind: 'clamped' | 'removed';
  message: string;
}

export interface CartState {
  items: CartIntentItem[];
  adjustmentNotices: CartAdjustmentNotice[];
}

export interface AddToCartPayload {
  productId: string;
  quantity?: number;
  maxStock: number;
}

export interface UpdateQuantityPayload {
  productId: string;
  quantity: number;
  maxStock: number;
}

export interface RestoreItemPayload {
  productId: string;
  quantity: number;
  maxStock: number;
}

export interface HydratedCartItem {
  productId: string;
  quantity: number;
  product: ProductDto;
  lineSubtotalCents: number;
}

export interface CartPricingSummary {
  subtotalCents: number;
  baseFeeCents: number;
  shippingCents: number;
  totalCents: number;
  remainingForFreeShippingCents: number;
  qualifiesForFreeShipping: boolean;
}

const initialState: CartState = {
  items: [],
  adjustmentNotices: [],
};

export const cartSlice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    addToCart(state, action: PayloadAction<AddToCartPayload>) {
      const { productId, maxStock } = action.payload;
      const requestedQty = Math.floor(action.payload.quantity ?? 1);

      if (!productId || maxStock <= 0 || requestedQty <= 0) {
        return;
      }

      const existing = state.items.find((item) => item.productId === productId);
      if (existing) {
        existing.quantity = Math.min(existing.quantity + requestedQty, maxStock);
      } else {
        state.items.push({
          productId,
          quantity: Math.min(requestedQty, maxStock),
        });
      }
    },

    updateQuantity(state, action: PayloadAction<UpdateQuantityPayload>) {
      const { productId, maxStock } = action.payload;
      const nextQuantity = Math.floor(action.payload.quantity);

      if (nextQuantity <= 0 || maxStock <= 0) {
        state.items = state.items.filter((item) => item.productId !== productId);
        return;
      }

      const existing = state.items.find((item) => item.productId === productId);
      if (existing) {
        existing.quantity = Math.min(nextQuantity, maxStock);
      }
    },

    removeFromCart(state, action: PayloadAction<string>) {
      const productId = action.payload;
      state.items = state.items.filter((item) => item.productId !== productId);
    },

    restoreItem(state, action: PayloadAction<RestoreItemPayload>) {
      const { productId, maxStock } = action.payload;
      const restoredQty = Math.floor(action.payload.quantity);

      if (!productId || maxStock <= 0 || restoredQty <= 0) {
        return;
      }

      const existing = state.items.find((item) => item.productId === productId);
      if (existing) {
        existing.quantity = Math.min(existing.quantity + restoredQty, maxStock);
      } else {
        state.items.push({
          productId,
          quantity: Math.min(restoredQty, maxStock),
        });
      }
    },

    clearCart(state) {
      state.items = [];
      state.adjustmentNotices = [];
    },

    reconcileWithCatalog(state, action: PayloadAction<ProductDto[]>) {
      const productsById = new Map<string, ProductDto>(
        action.payload.map((product) => [product.id, product]),
      );

      const reconciledItems: CartIntentItem[] = [];
      const notices: CartAdjustmentNotice[] = [];

      for (const item of state.items) {
        const product = productsById.get(item.productId);

        if (!product) {
          const fallbackName = 'un producto';
          notices.push({
            id: `removed-${item.productId}`,
            productId: item.productId,
            productName: fallbackName,
            kind: 'removed',
            message: `Retiramos ${fallbackName} porque se agotó en inventario.`,
          });
          continue;
        }

        if (product.stock <= 0) {
          notices.push({
            id: `removed-${product.id}`,
            productId: product.id,
            productName: product.name,
            kind: 'removed',
            message: `Retiramos ${product.name} porque se agotó en inventario.`,
          });
          continue;
        }

        if (item.quantity > product.stock) {
          reconciledItems.push({
            productId: product.id,
            quantity: product.stock,
          });
          notices.push({
            id: `clamped-${product.id}`,
            productId: product.id,
            productName: product.name,
            kind: 'clamped',
            message: `Ajustamos la cantidad de ${product.name} al inventario disponible (${product.stock} uds.).`,
          });
          continue;
        }

        reconciledItems.push(item);
      }

      state.items = reconciledItems;
      state.adjustmentNotices = notices;
    },

    dismissAdjustmentNotices(state) {
      state.adjustmentNotices = [];
    },
  },
});

export const {
  addToCart,
  updateQuantity,
  removeFromCart,
  restoreItem,
  clearCart,
  reconcileWithCatalog,
  dismissAdjustmentNotices,
} = cartSlice.actions;

export const cartReducer = cartSlice.reducer;

interface CartRootSlice {
  cart: CartState;
}

interface CartAndCatalogRootSlice {
  cart: CartState;
  catalog: CatalogState;
}

export const selectCartItems = (state: CartRootSlice): CartIntentItem[] =>
  state.cart.items;

export const selectCartAdjustmentNotices = (
  state: CartRootSlice,
): CartAdjustmentNotice[] => state.cart.adjustmentNotices;

export const selectCartCount = createSelector(
  [selectCartItems],
  (items): number => items.reduce((total, item) => total + item.quantity, 0),
);

export const selectCartQuantityByProductId = createSelector(
  [selectCartItems, (_state: CartRootSlice, productId: string) => productId],
  (items, productId): number =>
    items.find((item) => item.productId === productId)?.quantity ?? 0,
);

export const selectHydratedCartItems = createSelector(
  [selectCartItems, selectCatalogItems],
  (cartItems, catalogItems): HydratedCartItem[] => {
    const productsById = new Map<string, ProductDto>(
      catalogItems.map((product) => [product.id, product]),
    );

    const hydrated: HydratedCartItem[] = [];
    for (const item of cartItems) {
      const product = productsById.get(item.productId);
      if (product) {
        hydrated.push({
          productId: item.productId,
          quantity: item.quantity,
          product,
          lineSubtotalCents: product.priceCents * item.quantity,
        });
      }
    }
    return hydrated;
  },
);

export const selectCartPricing = createSelector(
  [selectHydratedCartItems],
  (hydratedItems: HydratedCartItem[]): CartPricingSummary => {
    const subtotalCents = hydratedItems.reduce(
      (sum, item) => sum + item.lineSubtotalCents,
      0,
    );
    const baseFeeCents = subtotalCents > 0 ? BASE_FEE_CENTS : 0;
    const shippingCents = calculateShippingCents(subtotalCents);
    const totalCents = calculateOrderTotalCents(subtotalCents);
    const qualifiesForFreeShipping =
      subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS;
    const remainingForFreeShippingCents = qualifiesForFreeShipping
      ? 0
      : FREE_SHIPPING_THRESHOLD_CENTS - subtotalCents;

    return {
      subtotalCents,
      baseFeeCents,
      shippingCents,
      totalCents,
      remainingForFreeShippingCents,
      qualifiesForFreeShipping,
    };
  },
);

export type { CartAndCatalogRootSlice };
