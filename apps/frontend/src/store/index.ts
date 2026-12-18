import {
  configureStore,
  createListenerMiddleware,
  isAnyOf,
} from '@reduxjs/toolkit';
import { trackProductEvent } from '@/lib/observability';
import {
  loadPersistedCart,
  savePersistedCart,
  type CartIntentItem,
} from './cart-persistence';
import {
  clearPersistedCheckout,
  loadPersistedCheckout,
  savePersistedCheckout,
  type PersistedCheckoutDraft,
} from './checkout-persistence';
import {
  addToCart,
  cartReducer,
  clearCart,
  reconcileWithCatalog,
  removeFromCart,
  restoreItem,
  updateQuantity,
  type CartState,
} from './slices/cart.slice';
import {
  catalogReducer, fetchCatalog, resetFilters, setCategoryFilter, setCertificationFilter,
} from './slices/catalog.slice';
import {
  buildInitialCheckoutState,
  checkoutReducer,
  clearCheckout,
  openCheckout,
  rotateIdempotencyKey,
  setLastCheckoutResult,
  setActiveTransactionId,
  setCheckoutStep,
  setInstallments,
  setMaskedCard,
  updateCustomerDraft,
  updateDeliveryDraft,
  type CheckoutState,
} from './slices/checkout.slice';

export function createAppStore(
  preloadedItems?: CartIntentItem[],
  preloadedCheckout?: PersistedCheckoutDraft | null,
) {
  const listenerMiddleware = createListenerMiddleware();

  listenerMiddleware.startListening({
    matcher: isAnyOf(
      addToCart,
      updateQuantity,
      removeFromCart,
      restoreItem,
      clearCart,
      reconcileWithCatalog,
    ),
    effect: (_action, listenerApi) => {
      const state = listenerApi.getState() as { cart: CartState };
      savePersistedCart(state.cart.items);
    },
  });

  listenerMiddleware.startListening({
    matcher: isAnyOf(
      updateCustomerDraft,
      updateDeliveryDraft,
      setInstallments,
      setMaskedCard,
      rotateIdempotencyKey,
      setActiveTransactionId,
      setCheckoutStep,
    ),
    effect: (_action, listenerApi) => {
      const state = listenerApi.getState() as { checkout: CheckoutState };
      savePersistedCheckout({
        step: state.checkout.step,
        customer: state.checkout.customer,
        delivery: state.checkout.delivery,
        installments: state.checkout.installments,
        maskedCard: state.checkout.maskedCard,
        idempotencyKey: state.checkout.idempotencyKey,
        activeTransactionId: state.checkout.activeTransactionId,
      });
    },
  });

  listenerMiddleware.startListening({
    actionCreator: clearCheckout,
    effect: () => {
      clearPersistedCheckout();
    },
  });

  listenerMiddleware.startListening({
    actionCreator: addToCart,
    effect: (action) => {
      trackProductEvent('cart_item_added', {
        productId: action.payload.productId,
        quantity: action.payload.quantity,
      });
    },
  });

  listenerMiddleware.startListening({
    actionCreator: removeFromCart,
    effect: (action) => {
      trackProductEvent('cart_item_removed', { productId: action.payload });
    },
  });

  listenerMiddleware.startListening({
    actionCreator: updateQuantity,
    effect: (action) => {
      trackProductEvent('cart_quantity_updated', {
        productId: action.payload.productId,
        quantity: action.payload.quantity,
      });
    },
  });

  listenerMiddleware.startListening({
    matcher: isAnyOf(setCategoryFilter, setCertificationFilter, resetFilters),
    effect: () => trackProductEvent('catalog_filtered'),
  });

  listenerMiddleware.startListening({
    actionCreator: openCheckout,
    effect: () => trackProductEvent('checkout_opened'),
  });

  listenerMiddleware.startListening({
    actionCreator: setCheckoutStep,
    effect: (action, listenerApi) => {
      const previousStep = (listenerApi.getOriginalState() as { checkout: CheckoutState }).checkout.step;
      if (action.payload > previousStep) {
        trackProductEvent('checkout_step_completed', { step: previousStep });
      }
    },
  });

  listenerMiddleware.startListening({
    actionCreator: setLastCheckoutResult,
    effect: (action, listenerApi) => {
      const previous = (listenerApi.getOriginalState() as { checkout: CheckoutState }).checkout.lastResult;
      const result = action.payload;
      if (result && (previous?.transactionId !== result.transactionId || previous.status !== result.status)) {
        trackProductEvent('checkout_outcome', { status: result.status });
      }
    },
  });

  listenerMiddleware.startListening({
    actionCreator: fetchCatalog.fulfilled,
    effect: (action, listenerApi) => {
      listenerApi.dispatch(reconcileWithCatalog(action.payload));
    },
  });

  const initialCartItems = preloadedItems ?? loadPersistedCart();
  const initialCheckout = buildInitialCheckoutState(
    preloadedCheckout !== undefined ? preloadedCheckout : loadPersistedCheckout(),
  );

  return configureStore({
    reducer: {
      catalog: catalogReducer,
      cart: cartReducer,
      checkout: checkoutReducer,
    },
    preloadedState: {
      cart: {
        items: initialCartItems,
        adjustmentNotices: [],
      },
      checkout: initialCheckout,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().prepend(listenerMiddleware.middleware),
  });
}

export const store = createAppStore();

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
