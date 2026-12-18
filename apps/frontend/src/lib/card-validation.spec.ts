import { jest } from '@jest/globals';
import { stubGlobal } from '@/test/stubs';
import { UUID_V4_PATTERN, generateUuidV4, isValidUuidV4 } from './uuid';
import {
  detectCardBrand,
  formatCardNumber,
  formatExpiryInput,
  parseAndValidateExpiry,
  passesLuhn,
  stripCardDigits,
  validateCardForm,
  validateCvc,
} from './card-validation';

describe('uuid utilities', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('generates valid RFC 4122 UUID v4 strings', () => {
    const first = generateUuidV4();
    const second = generateUuidV4();

    expect(first).toMatch(UUID_V4_PATTERN);
    expect(second).toMatch(UUID_V4_PATTERN);
    expect(isValidUuidV4(first)).toBe(true);
    expect(first).not.toBe(second);
  });

  it('falls back to crypto.getRandomValues when crypto.randomUUID is unavailable', () => {
    const originalCrypto = globalThis.crypto;
    const getRandomValuesSpy = jest.fn((arr: Uint8Array) => {
      for (let i = 0; i < arr.length; i += 1) {
        arr[i] = (i * 17 + 11) & 0xff;
      }
      return arr;
    });

    stubGlobal('crypto', {
      getRandomValues: getRandomValuesSpy,
    });

    try {
      const generated = generateUuidV4();
      expect(getRandomValuesSpy).toHaveBeenCalledTimes(1);
      expect(generated).toMatch(UUID_V4_PATTERN);
      expect(isValidUuidV4(generated)).toBe(true);
    } finally {
      stubGlobal('crypto', originalCrypto);
    }
  });

  it('rejects malformed or non-v4 UUID strings', () => {
    expect(isValidUuidV4('')).toBe(false);
    expect(isValidUuidV4('not-a-uuid')).toBe(false);
    // Version 1 UUID (version nibble is 1, not 4)
    expect(isValidUuidV4('550e8400-e29b-11d4-a716-446655440000')).toBe(false);
    // Invalid variant nibble (must be 8, 9, a, or b)
    expect(isValidUuidV4('550e8400-e29b-41d4-0716-446655440000')).toBe(false);
  });
});

describe('card-validation utilities', () => {
  it('strips non-digit characters and formats card numbers in 4-digit groups', () => {
    expect(stripCardDigits('4242-4242 4242 4242')).toBe('4242424242424242');
    expect(formatCardNumber('4242424242424242')).toBe('4242 4242 4242 4242');
    expect(formatCardNumber('4242 4242 42')).toBe('4242 4242 42');
    expect(formatCardNumber('abcd 5100 1234')).toBe('5100 1234');
  });

  it('detects VISA and MASTERCARD brands and returns null for unsupported prefixes', () => {
    expect(detectCardBrand('4242 4242')).toBe('VISA');
    expect(detectCardBrand('4111111111111111')).toBe('VISA');
    expect(detectCardBrand('5100 0000')).toBe('MASTERCARD');
    expect(detectCardBrand('5599 1234')).toBe('MASTERCARD');
    expect(detectCardBrand('2221 0000')).toBe('MASTERCARD');
    expect(detectCardBrand('2720 9999')).toBe('MASTERCARD');
    expect(detectCardBrand('2220 9999')).toBeNull();
    expect(detectCardBrand('2721 0000')).toBeNull();
    expect(detectCardBrand('3782 822463 10005')).toBeNull();
    expect(detectCardBrand('')).toBeNull();
  });

  it('validates card numbers using Luhn checksum and length bounds (13-19 digits)', () => {
    expect(passesLuhn('4242 4242 4242 4242')).toBe(true);
    expect(passesLuhn('4111 1111 1111 1111')).toBe(true);
    expect(passesLuhn('5555 5555 5555 4444')).toBe(true);
    expect(passesLuhn('4242 4242 4242 4243')).toBe(false);
    expect(passesLuhn('42424242')).toBe(false);
    expect(passesLuhn('')).toBe(false);
  });

  it('formats MM/AA expiry input cleanly', () => {
    expect(formatExpiryInput('1')).toBe('1');
    expect(formatExpiryInput('12')).toBe('12');
    expect(formatExpiryInput('1228')).toBe('12/28');
    expect(formatExpiryInput('08/3099')).toBe('08/30');
  });

  it('validates future and current MM/AA expiry dates relative to reference date', () => {
    const referenceDate = new Date(2026, 11, 17); // December 2026

    expect(parseAndValidateExpiry('12/26', referenceDate)).toEqual({
      valid: true,
      expMonth: '12',
      expYear: '26',
    });
    expect(parseAndValidateExpiry('01/27', referenceDate)).toEqual({
      valid: true,
      expMonth: '01',
      expYear: '27',
    });
    expect(parseAndValidateExpiry('11/26', referenceDate)).toEqual({
      valid: false,
    });
    expect(parseAndValidateExpiry('12/25', referenceDate)).toEqual({
      valid: false,
    });
    expect(parseAndValidateExpiry('00/28', referenceDate)).toEqual({
      valid: false,
    });
    expect(parseAndValidateExpiry('13/28', referenceDate)).toEqual({
      valid: false,
    });
    expect(parseAndValidateExpiry('12/2', referenceDate)).toEqual({
      valid: false,
    });
  });

  it('validates 3-4 digit CVC codes', () => {
    expect(validateCvc('123')).toBe(true);
    expect(validateCvc('1234')).toBe(true);
    expect(validateCvc('12')).toBe(false);
    expect(validateCvc('12345')).toBe(false);
    expect(validateCvc('12a')).toBe(false);
  });

  it('validates full card form and returns exact es-CO error messages', () => {
    const referenceDate = new Date(2026, 11, 17);

    const validResult = validateCardForm(
      {
        number: '4242 4242 4242 4242',
        cardHolder: 'Camila Mendoza',
        expiry: '12/28',
        cvc: '123',
      },
      1,
      referenceDate,
    );

    expect(validResult).toEqual({
      valid: true,
      errors: {},
      brand: 'VISA',
      last4: '4242',
      expMonth: '12',
      expYear: '28',
    });

    const invalidResult = validateCardForm(
      {
        number: '3782 8224 6310 005',
        cardHolder: 'Ana',
        expiry: '01/25',
        cvc: '12',
      },
      15,
      referenceDate,
    );

    expect(invalidResult.valid).toBe(false);
    expect(invalidResult.errors).toEqual({
      number: 'Ingresa un número de tarjeta válido (Visa o MasterCard).',
      cardHolder: 'Ingresa el nombre tal como aparece en la tarjeta (mínimo 5 caracteres).',
      expiry: 'Ingresa una fecha de vencimiento vigente (MM/AA).',
      cvc: 'Ingresa un código CVC válido de 3 o 4 dígitos.',
      installments: 'Selecciona entre 1 y 12 cuotas.',
    });
  });
});
