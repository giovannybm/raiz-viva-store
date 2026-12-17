import {
  configureStore,
  createListenerMiddleware,
  isAnyOf,
} from '@reduxjs/toolkit';
import {
  loadPersistedCart,
  savePersistedCart,
  type CartIntentItem,
} from './cart-persistence';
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
import { catalogReducer, fetchCatalog } from './slices/catalog.slice';

export function createAppStore(preloadedItems?: CartIntentItem[]) {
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
    actionCreator: fetchCatalog.fulfilled,
    effect: (action, listenerApi) => {
      listenerApi.dispatch(reconcileWithCatalog(action.payload));
    },
  });

  const initialCartItems = preloadedItems ?? loadPersistedCart();

  return configureStore({
    reducer: {
      catalog: catalogReducer,
      cart: cartReducer,
    },
    preloadedState: {
      cart: {
        items: initialCartItems,
        adjustmentNotices: [],
      },
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().prepend(listenerMiddleware.middleware),
  });
}

export const store = createAppStore();

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
