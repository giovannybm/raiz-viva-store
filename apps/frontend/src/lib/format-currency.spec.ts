import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatCOP } from './format-currency';
import { generateUuidV4, isValidUuidV4 } from './uuid';

describe('formatCOP & uuid edge cases', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('formats zero, positive, negative, NaN, and Infinity cents deterministically', () => {
    expect(formatCOP(0)).toBe('$0 COP');
    expect(formatCOP(8_900_000)).toBe('$89.000 COP');
    expect(formatCOP(-1_250_000)).toBe('-$12.500 COP');
    expect(formatCOP(Number.NaN)).toBe('$0 COP');
    expect(formatCOP(Number.POSITIVE_INFINITY)).toBe('$0 COP');
    expect(formatCOP(Number.NEGATIVE_INFINITY)).toBe('$0 COP');
  });

  it('falls back to crypto.getRandomValues when crypto.randomUUID is unavailable', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i += 1) {
          arr[i] = (i * 17 + 3) & 0xff;
        }
        return arr;
      },
    });

    const uuid = generateUuidV4();
    expect(isValidUuidV4(uuid)).toBe(true);
  });

  it('throws when globalThis.crypto is unavailable', () => {
    vi.stubGlobal('crypto', undefined);
    expect(() => generateUuidV4()).toThrow(
      'Cryptographically secure random generator is unavailable.',
    );
  });
});
