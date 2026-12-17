import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type {
  CheckoutResultDto,
  CustomerInputDto,
  DeliveryInputDto,
} from '@raiz-viva/shared';
import { generateUuidV4, isValidUuidV4 } from '@/lib/uuid';
import type {
  MaskedCardInfo,
  PersistedCheckoutDraft,
} from '@/store/checkout-persistence';

export type CheckoutStep = 1 | 2 | 3;

export const EMPTY_CUSTOMER: CustomerInputDto = {
  fullName: '',
  email: '',
  phone: '',
};

export const EMPTY_DELIVERY: DeliveryInputDto = {
  address: '',
  city: '',
  department: '',
};

export interface CheckoutState {
  isOpen: boolean;
  step: CheckoutStep;
  customer: CustomerInputDto;
  delivery: DeliveryInputDto;
  installments: number;
  maskedCard: MaskedCardInfo | null;
  idempotencyKey: string;
  activeTransactionId: string | null;
  lastResult: CheckoutResultDto | null;
}

function clampInstallments(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(12, Math.max(1, Math.trunc(value)));
}

function mintDistinctUuidV4(previous: string): string {
  let next = generateUuidV4();
  while (next === previous) {
    next = generateUuidV4();
  }
  return next;
}

export function buildInitialCheckoutState(
  persisted: PersistedCheckoutDraft | null,
): CheckoutState {
  const validKey =
    persisted?.idempotencyKey && isValidUuidV4(persisted.idempotencyKey)
      ? persisted.idempotencyKey
      : generateUuidV4();

  const customer: CustomerInputDto = persisted
    ? {
        fullName: persisted.customer.fullName,
        email: persisted.customer.email,
        phone: persisted.customer.phone,
      }
    : { ...EMPTY_CUSTOMER };

  const delivery: DeliveryInputDto = persisted
    ? {
        address: persisted.delivery.address,
        city: persisted.delivery.city,
        department: persisted.delivery.department,
        ...(persisted.delivery.postalCode !== undefined
          ? { postalCode: persisted.delivery.postalCode }
          : {}),
        ...(persisted.delivery.notes !== undefined
          ? { notes: persisted.delivery.notes }
          : {}),
      }
    : { ...EMPTY_DELIVERY };

  const installments = persisted ? clampInstallments(persisted.installments) : 1;

  if (persisted?.activeTransactionId && isValidUuidV4(persisted.activeTransactionId)) {
    return {
      isOpen: true,
      step: 3,
      customer,
      delivery,
      installments,
      maskedCard: persisted.maskedCard
        ? { brand: persisted.maskedCard.brand, last4: persisted.maskedCard.last4 }
        : null,
      idempotencyKey: validKey,
      activeTransactionId: persisted.activeTransactionId,
      lastResult: null,
    };
  }

  return {
    isOpen: false,
    step: 1,
    customer,
    delivery,
    installments,
    maskedCard: null,
    idempotencyKey: validKey,
    activeTransactionId: null,
    lastResult: null,
  };
}

const checkoutSlice = createSlice({
  name: 'checkout',
  initialState: (): CheckoutState => buildInitialCheckoutState(null),
  reducers: {
    openCheckout(state) {
      state.isOpen = true;
      if (state.activeTransactionId && isValidUuidV4(state.activeTransactionId)) {
        state.step = 3;
      } else {
        state.step = 1;
        if (!isValidUuidV4(state.idempotencyKey)) {
          state.idempotencyKey = generateUuidV4();
        }
      }
    },
    closeCheckout(state) {
      state.isOpen = false;
    },
    setCheckoutStep(state, action: PayloadAction<CheckoutStep>) {
      state.step = action.payload;
    },
    updateCustomerDraft(state, action: PayloadAction<Partial<CustomerInputDto>>) {
      const { fullName, email, phone } = action.payload;
      if (typeof fullName === 'string') {
        state.customer.fullName = fullName;
      }
      if (typeof email === 'string') {
        state.customer.email = email;
      }
      if (typeof phone === 'string') {
        state.customer.phone = phone;
      }
    },
    updateDeliveryDraft(state, action: PayloadAction<Partial<DeliveryInputDto>>) {
      const { address, city, department, postalCode, notes } = action.payload;
      if (typeof address === 'string') {
        state.delivery.address = address;
      }
      if (typeof city === 'string') {
        state.delivery.city = city;
      }
      if (typeof department === 'string') {
        state.delivery.department = department;
      }
      if (postalCode !== undefined) {
        state.delivery.postalCode = postalCode;
      }
      if (notes !== undefined) {
        state.delivery.notes = notes;
      }
    },
    setInstallments(state, action: PayloadAction<number>) {
      state.installments = clampInstallments(action.payload);
    },
    setMaskedCard(state, action: PayloadAction<MaskedCardInfo | null>) {
      if (
        action.payload &&
        (action.payload.brand === 'VISA' || action.payload.brand === 'MASTERCARD') &&
        /^\d{4}$/.test(action.payload.last4)
      ) {
        state.maskedCard = {
          brand: action.payload.brand,
          last4: action.payload.last4,
        };
      } else {
        state.maskedCard = null;
      }
    },
    rotateIdempotencyKey(state) {
      state.idempotencyKey = mintDistinctUuidV4(state.idempotencyKey);
    },
    setActiveTransactionId(state, action: PayloadAction<string | null>) {
      state.activeTransactionId =
        action.payload && isValidUuidV4(action.payload) ? action.payload : null;
    },
    setLastCheckoutResult(state, action: PayloadAction<CheckoutResultDto | null>) {
      state.lastResult = action.payload;
    },
    clearCheckout(
      state,
      action: PayloadAction<{ keepOpenAtStep3?: boolean } | undefined>,
    ) {
      const keepOpenAtStep3 = action.payload?.keepOpenAtStep3 === true;

      state.customer = { ...EMPTY_CUSTOMER };
      state.delivery = { ...EMPTY_DELIVERY };
      state.installments = 1;
      state.maskedCard = null;
      state.activeTransactionId = null;
      state.idempotencyKey = mintDistinctUuidV4(state.idempotencyKey);

      if (keepOpenAtStep3) {
        state.isOpen = true;
        state.step = 3;
      } else {
        state.isOpen = false;
        state.step = 1;
        state.lastResult = null;
      }
    },
  },
});

export const {
  openCheckout,
  closeCheckout,
  setCheckoutStep,
  updateCustomerDraft,
  updateDeliveryDraft,
  setInstallments,
  setMaskedCard,
  rotateIdempotencyKey,
  setActiveTransactionId,
  setLastCheckoutResult,
  clearCheckout,
} = checkoutSlice.actions;

export const checkoutReducer = checkoutSlice.reducer;

export const selectCheckoutState = (state: { checkout: CheckoutState }) =>
  state.checkout;
export const selectIsCheckoutOpen = (state: { checkout: CheckoutState }) =>
  state.checkout.isOpen;
export const selectCheckoutStep = (state: { checkout: CheckoutState }) =>
  state.checkout.step;
export const selectCheckoutCustomer = (state: { checkout: CheckoutState }) =>
  state.checkout.customer;
export const selectCheckoutDelivery = (state: { checkout: CheckoutState }) =>
  state.checkout.delivery;
export const selectCheckoutInstallments = (state: { checkout: CheckoutState }) =>
  state.checkout.installments;
export const selectCheckoutMaskedCard = (state: { checkout: CheckoutState }) =>
  state.checkout.maskedCard;
export const selectCheckoutIdempotencyKey = (state: { checkout: CheckoutState }) =>
  state.checkout.idempotencyKey;
export const selectActiveTransactionId = (state: { checkout: CheckoutState }) =>
  state.checkout.activeTransactionId;
export const selectLastCheckoutResult = (state: { checkout: CheckoutState }) =>
  state.checkout.lastResult;
