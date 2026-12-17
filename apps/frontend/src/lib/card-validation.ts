export type CardBrand = 'VISA' | 'MASTERCARD';

export interface EphemeralCardFormState {
  number: string;
  cardHolder: string;
  expiry: string;
  cvc: string;
}

export interface CardValidationErrors {
  number?: string;
  cardHolder?: string;
  expiry?: string;
  cvc?: string;
  installments?: string;
}

export interface ExpiryValidationResult {
  valid: boolean;
  expMonth?: string;
  expYear?: string;
}

export interface CardFormValidationResult {
  valid: boolean;
  errors: CardValidationErrors;
  brand: CardBrand | null;
  last4: string | null;
  expMonth?: string;
  expYear?: string;
}

const CARD_NUMBER_ERROR = 'Ingresa un número de tarjeta válido (Visa o MasterCard).';
const CARD_HOLDER_ERROR =
  'Ingresa el nombre tal como aparece en la tarjeta (mínimo 5 caracteres).';
const CARD_EXPIRY_ERROR = 'Ingresa una fecha de vencimiento vigente (MM/AA).';
const CARD_CVC_ERROR = 'Ingresa un código CVC válido de 3 o 4 dígitos.';
const CARD_INSTALLMENTS_ERROR = 'Selecciona entre 1 y 12 cuotas.';

export function stripCardDigits(raw: string): string {
  return raw.replace(/\D+/g, '');
}

export function formatCardNumber(raw: string): string {
  const digits = stripCardDigits(raw).slice(0, 19);
  const groups = digits.match(/.{1,4}/g);
  return groups ? groups.join(' ') : '';
}

export function detectCardBrand(raw: string): CardBrand | null {
  const digits = stripCardDigits(raw);
  if (digits.length === 0) {
    return null;
  }

  if (digits.startsWith('4')) {
    return 'VISA';
  }

  if (digits.length >= 2) {
    const firstTwo = Number.parseInt(digits.slice(0, 2), 10);
    if (firstTwo >= 51 && firstTwo <= 55) {
      return 'MASTERCARD';
    }
  }

  if (digits.length >= 4) {
    const firstFour = Number.parseInt(digits.slice(0, 4), 10);
    if (firstFour >= 2221 && firstFour <= 2720) {
      return 'MASTERCARD';
    }
  }

  return null;
}

export function passesLuhn(raw: string): boolean {
  const digits = stripCardDigits(raw);
  if (digits.length < 13 || digits.length > 19) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number.parseInt(digits.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

export function formatExpiryInput(raw: string): string {
  const digits = stripCardDigits(raw).slice(0, 4);
  if (digits.length <= 2) {
    return digits;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function parseAndValidateExpiry(
  rawExpiry: string,
  now: Date = new Date(),
): ExpiryValidationResult {
  const match = rawExpiry.trim().match(/^(\d{2})\/(\d{2})$/);
  if (!match) {
    return { valid: false };
  }

  const expMonth = match[1];
  const expYear = match[2];
  const monthNum = Number.parseInt(expMonth, 10);
  const yearNum = 2000 + Number.parseInt(expYear, 10);

  if (monthNum < 1 || monthNum > 12) {
    return { valid: false };
  }

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  if (yearNum < currentYear || (yearNum === currentYear && monthNum < currentMonth)) {
    return { valid: false };
  }

  return {
    valid: true,
    expMonth,
    expYear,
  };
}

export function validateCvc(rawCvc: string): boolean {
  return /^\d{3,4}$/.test(rawCvc.trim());
}

export function validateCardForm(
  card: EphemeralCardFormState,
  installments: number,
  now: Date = new Date(),
): CardFormValidationResult {
  const errors: CardValidationErrors = {};
  const digits = stripCardDigits(card.number);
  const brand = detectCardBrand(digits);

  if (!brand || !passesLuhn(digits)) {
    errors.number = CARD_NUMBER_ERROR;
  }

  if (card.cardHolder.trim().length < 5) {
    errors.cardHolder = CARD_HOLDER_ERROR;
  }

  const expiryResult = parseAndValidateExpiry(card.expiry, now);
  if (!expiryResult.valid) {
    errors.expiry = CARD_EXPIRY_ERROR;
  }

  if (!validateCvc(card.cvc)) {
    errors.cvc = CARD_CVC_ERROR;
  }

  if (!Number.isInteger(installments) || installments < 1 || installments > 12) {
    errors.installments = CARD_INSTALLMENTS_ERROR;
  }

  const valid = Object.keys(errors).length === 0;

  return {
    valid,
    errors,
    brand,
    last4: digits.length >= 4 ? digits.slice(-4) : null,
    ...(expiryResult.valid
      ? { expMonth: expiryResult.expMonth, expYear: expiryResult.expYear }
      : {}),
  };
}
