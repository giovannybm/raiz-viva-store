import { jest } from '@jest/globals';
import { TransactionStatus, type CheckoutResultDto } from '@raiz-viva/shared';
import { isValidUuidV4 } from '@/lib/uuid';
import {
  CHECKOUT_STORAGE_KEY,
  clearPersistedCheckout,
  loadPersistedCheckout,
  savePersistedCheckout,
  type PersistedCheckoutDraft,
} from '@/store/checkout-persistence';
import { createAppStore } from '@/store';
import {
  clearCheckout,
  closeCheckout,
  openCheckout,
  rotateIdempotencyKey,
  selectActiveTransactionId,
  selectCheckoutCustomer,
  selectCheckoutDelivery,
  selectCheckoutIdempotencyKey,
  selectCheckoutInstallments,
  selectCheckoutMaskedCard,
  selectCheckoutStep,
  selectIsCheckoutOpen,
  selectLastCheckoutResult,
  setActiveTransactionId,
  setCheckoutStep,
  setInstallments,
  setLastCheckoutResult,
  setMaskedCard,
  updateCustomerDraft,
  updateDeliveryDraft,
} from './checkout.slice';

const VALID_UUID_A = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_B = '22222222-2222-4222-8222-222222222222';

const SAMPLE_RESULT: CheckoutResultDto = {
  transactionId: VALID_UUID_B,
  reference: 'RV-TX-20261217-001',
  gatewayTransactionId: 'gw-tx-999',
  status: TransactionStatus.APPROVED,
  statusMessage: null,
  currency: 'COP',
  subtotalCents: 8_900_000,
  baseFeeCents: 300_000,
  shippingFeeCents: 1_200_000,
  totalAmountCents: 10_400_000,
  customer: {
    fullName: 'Camila Mendoza',
    email: 'camila@ejemplo.co',
    phone: '3001234567',
  },
  delivery: {
    address: 'Calle 85 #14-20',
    city: 'Bogotá',
    department: 'Bogotá D.C.',
    postalCode: '110221',
    notes: 'Portería',
    status: 'CONFIRMED',
  },
  items: [
    {
      productId: VALID_UUID_A,
      productName: 'Ashwagandha KSM-66 Orgánica',
      productSlug: 'ashwagandha-ksm66',
      quantity: 1,
      unitPriceCents: 8_900_000,
      lineTotalCents: 8_900_000,
    },
  ],
  createdAt: '2026-12-17T19:00:00.000Z',
  updatedAt: '2026-12-17T19:00:05.000Z',
};

describe('checkout-persistence (PCI allowlist)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('strips injected sensitive card fields on savePersistedCheckout', () => {
    const poisoned = {
      step: 2,
      customer: {
        fullName: 'Camila Mendoza',
        email: 'camila@ejemplo.co',
        phone: '3001234567',
        cardNumber: '4242424242424242',
      },
      delivery: {
        address: 'Calle 85 #14-20',
        city: 'Bogotá',
        department: 'Bogotá D.C.',
        cvc: '123',
      },
      installments: 3,
      maskedCard: {
        brand: 'VISA',
        last4: '4242',
        pan: '4242424242424242',
        expiry: '12/28',
      },
      idempotencyKey: VALID_UUID_A,
      activeTransactionId: null,
      pan: '4242424242424242',
      cardNumber: '4242424242424242',
      cvc: '123',
      expiry: '12/28',
      cardHolder: 'Camila Mendoza',
      cardToken: 'tok_test_secret_123',
      acceptanceToken: 'eyJ_secret',
    } as unknown as PersistedCheckoutDraft;

    savePersistedCheckout(poisoned);

    const raw = window.sessionStorage.getItem(CHECKOUT_STORAGE_KEY);
    expect(window.localStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();
    expect(raw).not.toBeNull();
    expect(raw).not.toContain('4242424242424242');
    expect(raw).not.toContain('cardNumber');
    expect(raw).not.toContain('pan');
    expect(raw).not.toContain('cvc');
    expect(raw).not.toContain('expiry');
    expect(raw).not.toContain('cardHolder');
    expect(raw).not.toContain('cardToken');
    expect(raw).not.toContain('acceptanceToken');

    const parsed = JSON.parse(raw!) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual([
      'activeTransactionId',
      'customer',
      'delivery',
      'idempotencyKey',
      'installments',
      'maskedCard',
      'savedAt',
      'step',
    ]);
  });

  it('expires drafts older than 30 minutes and scrubs legacy localStorage copy', () => {
    const baseTime = 1_700_000_000_000;
    window.localStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify({ step: 2 }));
    savePersistedCheckout(
      {
        step: 2,
        customer: { fullName: 'Ana', email: 'ana@example.com', phone: '3001234567' },
        delivery: { address: 'Calle 1', city: 'Bogotá', department: 'Bogotá D.C.' },
        installments: 1,
        maskedCard: null,
        idempotencyKey: VALID_UUID_A,
        activeTransactionId: null,
      },
      baseTime,
    );

    expect(loadPersistedCheckout(baseTime + 5 * 60 * 1000)).not.toBeNull();
    expect(window.localStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();

    expect(loadPersistedCheckout(baseTime + 31 * 60 * 1000)).toBeNull();
    expect(window.sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();
  });

  it('strips unknown/sensitive properties on loadPersistedCheckout and handles malformed JSON', () => {
    window.sessionStorage.setItem(CHECKOUT_STORAGE_KEY, '{not-valid-json');
    expect(loadPersistedCheckout()).toBeNull();

    window.sessionStorage.setItem(
      CHECKOUT_STORAGE_KEY,
      JSON.stringify({
        step: 2,
        customer: {
          fullName: 'Mateo Silva',
          email: 'mateo@ejemplo.co',
          phone: '3115556677',
          pan: '4111111111111111',
        },
        delivery: {
          address: 'Carrera 7 #71-21',
          city: 'Bogotá',
          department: 'Bogotá D.C.',
        },
        installments: 99,
        maskedCard: { brand: 'MASTERCARD', last4: '4444', cvc: '999' },
        idempotencyKey: VALID_UUID_A,
        activeTransactionId: 'not-a-uuid',
        cardToken: 'tok_leak',
      }),
    );

    const loaded = loadPersistedCheckout();
    expect(loaded).not.toBeNull();
    expect(loaded?.installments).toBe(12);
    expect(loaded?.activeTransactionId).toBeNull();
    expect(loaded?.maskedCard).toEqual({ brand: 'MASTERCARD', last4: '4444' });
    expect(loaded?.customer).toEqual({
      fullName: 'Mateo Silva',
      email: 'mateo@ejemplo.co',
      phone: '3115556677',
    });
    expect(loaded).not.toHaveProperty('cardToken');

    clearPersistedCheckout();
    expect(window.sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();
  });

  it('sanitizes invalid step, installments clamping (0, 99, NaN), invalid maskedCard, and non-object JSON', () => {
    window.sessionStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify(['not-an-object']));
    expect(loadPersistedCheckout()).toBeNull();

    // Invalid step (99), installments = 0, invalid brand
    window.sessionStorage.setItem(
      CHECKOUT_STORAGE_KEY,
      JSON.stringify({
        step: 99,
        customer: null,
        delivery: { address: 'Calle 10', city: 'Cali', department: 'Valle', postalCode: '760001', notes: 'Casa' },
        installments: 0,
        maskedCard: { brand: 'AMEX', last4: '1234' },
        idempotencyKey: 'invalid-key',
      }),
    );
    const first = loadPersistedCheckout();
    expect(first?.step).toBe(1);
    expect(first?.installments).toBe(1);
    expect(first?.maskedCard).toBeNull();
    expect(first?.customer).toEqual({ fullName: '', email: '', phone: '' });
    expect(first?.delivery).toEqual({
      address: 'Calle 10',
      city: 'Cali',
      department: 'Valle',
      postalCode: '760001',
      notes: 'Casa',
    });
    expect(isValidUuidV4(first?.idempotencyKey ?? '')).toBe(true);

    // Non-numeric installments (NaN -> serialized as null) and invalid last4
    window.sessionStorage.setItem(
      CHECKOUT_STORAGE_KEY,
      JSON.stringify({
        step: 'invalid',
        installments: null,
        maskedCard: { brand: 'VISA', last4: '12ab' },
      }),
    );
    const second = loadPersistedCheckout();
    expect(second?.step).toBe(1);
    expect(second?.installments).toBe(1);
    expect(second?.maskedCard).toBeNull();
  });

  it('degrades gracefully when localStorage throws quota or security errors on read, write, or clear', () => {
    const getItemSpy = jest
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('SecurityError');
      });
    const setItemSpy = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });
    const removeItemSpy = jest
      .spyOn(Storage.prototype, 'removeItem')
      .mockImplementation(() => {
        throw new Error('SecurityError');
      });

    try {
      expect(loadPersistedCheckout()).toBeNull();
      expect(() =>
        savePersistedCheckout({
          step: 1,
          customer: { fullName: '', email: '', phone: '' },
          delivery: { address: '', city: '', department: '' },
          installments: Number.NaN,
          maskedCard: null,
          idempotencyKey: VALID_UUID_A,
          activeTransactionId: null,
        }),
      ).not.toThrow();
      expect(() => clearPersistedCheckout()).not.toThrow();
    } finally {
      getItemSpy.mockRestore();
      setItemSpy.mockRestore();
      removeItemSpy.mockRestore();
    }
  });
});

describe('checkoutSlice and store hydration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('hydrates isOpen=true and step=3 when persisted activeTransactionId is a valid UUID v4', () => {
    savePersistedCheckout({
      step: 2,
      customer: {
        fullName: 'Camila Mendoza',
        email: 'camila@ejemplo.co',
        phone: '3001234567',
      },
      delivery: {
        address: 'Calle 85 #14-20',
        city: 'Bogotá',
        department: 'Bogotá D.C.',
      },
      installments: 2,
      maskedCard: { brand: 'VISA', last4: '4242' },
      idempotencyKey: VALID_UUID_A,
      activeTransactionId: VALID_UUID_B,
    });

    const store = createAppStore([]);
    const state = store.getState();

    expect(selectIsCheckoutOpen(state)).toBe(true);
    expect(selectCheckoutStep(state)).toBe(3);
    expect(selectActiveTransactionId(state)).toBe(VALID_UUID_B);
    expect(selectCheckoutIdempotencyKey(state)).toBe(VALID_UUID_A);
    expect(selectCheckoutMaskedCard(state)).toEqual({ brand: 'VISA', last4: '4242' });
  });

  it('hydrates isOpen=false and step=1 with restored customer/delivery draft when activeTransactionId is null', () => {
    savePersistedCheckout({
      step: 2,
      customer: {
        fullName: 'Camila Mendoza',
        email: 'camila@ejemplo.co',
        phone: '3001234567',
      },
      delivery: {
        address: 'Calle 85 #14-20',
        city: 'Bogotá',
        department: 'Bogotá D.C.',
      },
      installments: 3,
      maskedCard: { brand: 'VISA', last4: '4242' },
      idempotencyKey: VALID_UUID_A,
      activeTransactionId: null,
    });

    const store = createAppStore([]);
    const state = store.getState();

    expect(selectIsCheckoutOpen(state)).toBe(false);
    expect(selectCheckoutStep(state)).toBe(1);
    expect(selectActiveTransactionId(state)).toBeNull();
    expect(selectCheckoutMaskedCard(state)).toBeNull();
    expect(selectCheckoutCustomer(state).fullName).toBe('Camila Mendoza');
    expect(selectCheckoutDelivery(state).city).toBe('Bogotá');
    expect(selectCheckoutInstallments(state)).toBe(3);
  });

  it('persists non-sensitive checkout updates via listener middleware and rotates idempotencyKey', () => {
    const store = createAppStore([], null);
    const initialKey = selectCheckoutIdempotencyKey(store.getState());
    expect(isValidUuidV4(initialKey)).toBe(true);

    store.dispatch(openCheckout());
    expect(selectIsCheckoutOpen(store.getState())).toBe(true);
    expect(selectCheckoutStep(store.getState())).toBe(1);

    store.dispatch(
      updateCustomerDraft({
        fullName: 'Lucía Gómez',
        email: 'lucia@ejemplo.co',
        phone: '3109876543',
      }),
    );
    store.dispatch(
      updateDeliveryDraft({
        address: 'Carrera 43A #1-50',
        city: 'Medellín',
        department: 'Antioquia',
      }),
    );
    store.dispatch(setInstallments(4));
    store.dispatch(setMaskedCard({ brand: 'VISA', last4: '4242' }));
    store.dispatch(setCheckoutStep(2));
    store.dispatch(setActiveTransactionId(VALID_UUID_B));

    const persisted = loadPersistedCheckout();
    expect(persisted?.customer.fullName).toBe('Lucía Gómez');
    expect(persisted?.delivery.department).toBe('Antioquia');
    expect(persisted?.installments).toBe(4);
    expect(persisted?.maskedCard).toEqual({ brand: 'VISA', last4: '4242' });
    expect(persisted?.step).toBe(2);
    expect(persisted?.activeTransactionId).toBe(VALID_UUID_B);

    store.dispatch(rotateIdempotencyKey());
    const rotatedKey = selectCheckoutIdempotencyKey(store.getState());
    expect(isValidUuidV4(rotatedKey)).toBe(true);
    expect(rotatedKey).not.toBe(initialKey);
    expect(loadPersistedCheckout()?.idempotencyKey).toBe(rotatedKey);

    store.dispatch(closeCheckout());
    expect(selectIsCheckoutOpen(store.getState())).toBe(false);
  });

  it('clearCheckout resets state, clears storage, and supports keepOpenAtStep3 for APPROVED receipt', () => {
    const store = createAppStore([], null);
    const keyBefore = selectCheckoutIdempotencyKey(store.getState());

    store.dispatch(openCheckout());
    store.dispatch(
      updateCustomerDraft({
        fullName: 'Camila Mendoza',
        email: 'camila@ejemplo.co',
        phone: '3001234567',
      }),
    );
    store.dispatch(setCheckoutStep(3));
    store.dispatch(setActiveTransactionId(VALID_UUID_B));
    store.dispatch(setLastCheckoutResult(SAMPLE_RESULT));

    expect(window.sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).not.toBeNull();

    // Keep APPROVED receipt visible at Step 3 while wiping persisted storage
    store.dispatch(clearCheckout({ keepOpenAtStep3: true }));

    expect(window.sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();
    expect(selectIsCheckoutOpen(store.getState())).toBe(true);
    expect(selectCheckoutStep(store.getState())).toBe(3);
    expect(selectLastCheckoutResult(store.getState())).toEqual(SAMPLE_RESULT);
    expect(selectActiveTransactionId(store.getState())).toBeNull();
    expect(selectCheckoutCustomer(store.getState()).fullName).toBe('');
    expect(selectCheckoutIdempotencyKey(store.getState())).not.toBe(keyBefore);

    // Standard clearCheckout closes modal and clears lastResult
    store.dispatch(clearCheckout());
    expect(selectIsCheckoutOpen(store.getState())).toBe(false);
    expect(selectCheckoutStep(store.getState())).toBe(1);
    expect(selectLastCheckoutResult(store.getState())).toBeNull();
  });
});
