import type { CustomerInputDto, DeliveryInputDto } from '@raiz-viva/shared';
import type { CardBrand } from '@/lib/card-validation';
import { generateUuidV4, isValidUuidV4 } from '@/lib/uuid';

export const CHECKOUT_STORAGE_KEY = 'raiz_viva_checkout_v1' as const;

export type PersistedCheckoutStep = 1 | 2 | 3;

export interface MaskedCardInfo {
  brand: CardBrand;
  last4: string;
}

export interface PersistedCheckoutDraft {
  step: PersistedCheckoutStep;
  customer: CustomerInputDto;
  delivery: DeliveryInputDto;
  installments: number;
  maskedCard: MaskedCardInfo | null;
  idempotencyKey: string;
  activeTransactionId: string | null;
}

function sanitizeStep(value: unknown): PersistedCheckoutStep {
  if (value === 1 || value === 2 || value === 3) {
    return value;
  }
  return 1;
}

function sanitizeInstallments(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 1;
  }
  const rounded = Math.trunc(value);
  return Math.min(12, Math.max(1, rounded));
}

function sanitizeCustomer(value: unknown): CustomerInputDto {
  const candidate =
    value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return {
    fullName: typeof candidate.fullName === 'string' ? candidate.fullName : '',
    email: typeof candidate.email === 'string' ? candidate.email : '',
    phone: typeof candidate.phone === 'string' ? candidate.phone : '',
  };
}

function sanitizeDelivery(value: unknown): DeliveryInputDto {
  const candidate =
    value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

  return {
    address: typeof candidate.address === 'string' ? candidate.address : '',
    city: typeof candidate.city === 'string' ? candidate.city : '',
    department: typeof candidate.department === 'string' ? candidate.department : '',
    ...(typeof candidate.postalCode === 'string'
      ? { postalCode: candidate.postalCode }
      : {}),
    ...(typeof candidate.notes === 'string' ? { notes: candidate.notes } : {}),
  };
}

function sanitizeMaskedCard(value: unknown): MaskedCardInfo | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  const brand =
    candidate.brand === 'VISA' || candidate.brand === 'MASTERCARD'
      ? candidate.brand
      : null;
  const last4 =
    typeof candidate.last4 === 'string' && /^\d{4}$/.test(candidate.last4)
      ? candidate.last4
      : null;

  if (!brand || !last4) {
    return null;
  }
  return { brand, last4 };
}

function buildAllowlistedDraft(input: Record<string, unknown>): PersistedCheckoutDraft {
  const rawKey = input.idempotencyKey;
  const idempotencyKey =
    typeof rawKey === 'string' && isValidUuidV4(rawKey) ? rawKey : generateUuidV4();

  const rawTxId = input.activeTransactionId;
  const activeTransactionId =
    typeof rawTxId === 'string' && isValidUuidV4(rawTxId) ? rawTxId : null;

  return {
    step: sanitizeStep(input.step),
    customer: sanitizeCustomer(input.customer),
    delivery: sanitizeDelivery(input.delivery),
    installments: sanitizeInstallments(input.installments),
    maskedCard: sanitizeMaskedCard(input.maskedCard),
    idempotencyKey,
    activeTransactionId,
  };
}

/**
 * Reads non-sensitive checkout progress from localStorage (raiz_viva_checkout_v1).
 * Strictly allowlists the 7 safe fields and strips any injected or tampered properties.
 * Falls back safely to null on malformed JSON or unavailable storage.
 */
export function loadPersistedCheckout(): PersistedCheckoutDraft | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(CHECKOUT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return buildAllowlistedDraft(parsed as Record<string, unknown>);
  } catch {
    return null;
  }
}

/**
 * Persists strictly allowlisted non-sensitive checkout progress to localStorage.
 * Raw PAN, CVC, expiry, cardHolder, cardToken, and acceptance tokens are never written.
 */
export function savePersistedCheckout(draft: PersistedCheckoutDraft): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    const safeDraft = buildAllowlistedDraft(draft as unknown as Record<string, unknown>);
    window.localStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify(safeDraft));
  } catch {
    // Ignore storage quota or private-mode security errors
  }
}

export function clearPersistedCheckout(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.removeItem(CHECKOUT_STORAGE_KEY);
  } catch {
    // Ignore storage security errors
  }
}
