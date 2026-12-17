import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const validBase = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/raiz_viva',
  };

  it('returns defaults and trims DATABASE_URL and optional strings', () => {
    const result = validateEnv({
      DATABASE_URL: '  postgresql://user:pass@localhost:5432/raiz_viva  ',
      FRONTEND_URL: '  https://shop.raizviva.test  ',
      PAYMENT_GATEWAY_URL: '  https://sandbox.gateway.test/v1  ',
      PAYMENT_PUBLIC_KEY: '  pub_test_abc  ',
      PAYMENT_PRIVATE_KEY: '  prv_test_xyz  ',
      PAYMENT_INTEGRITY_SECRET: '  integrity_secret  ',
      PAYMENT_EVENTS_SECRET: '  events_secret  ',
      PORT: '4000',
      PAYMENT_POLL_MAX_ATTEMPTS: '8',
      PAYMENT_POLL_BASE_DELAY_MS: '250',
      PAYMENT_POLL_MAX_DELAY_MS: '4000',
    });

    expect(result.DATABASE_URL).toBe(
      'postgresql://user:pass@localhost:5432/raiz_viva',
    );
    expect(result.PORT).toBe(4000);
    expect(result.FRONTEND_URL).toBe('https://shop.raizviva.test');
    expect(result.PAYMENT_GATEWAY_URL).toBe('https://sandbox.gateway.test/v1');
    expect(result.PAYMENT_PUBLIC_KEY).toBe('pub_test_abc');
    expect(result.PAYMENT_PRIVATE_KEY).toBe('prv_test_xyz');
    expect(result.PAYMENT_INTEGRITY_SECRET).toBe('integrity_secret');
    expect(result.PAYMENT_EVENTS_SECRET).toBe('events_secret');
    expect(result.PAYMENT_POLL_MAX_ATTEMPTS).toBe(8);
    expect(result.PAYMENT_POLL_BASE_DELAY_MS).toBe(250);
    expect(result.PAYMENT_POLL_MAX_DELAY_MS).toBe(4000);
  });

  it('applies default PORT, FRONTEND_URL, and polling settings when omitted or empty', () => {
    const result = validateEnv({
      ...validBase,
      PORT: '',
      FRONTEND_URL: '   ',
      PAYMENT_POLL_MAX_ATTEMPTS: undefined,
      PAYMENT_POLL_BASE_DELAY_MS: null,
      PAYMENT_POLL_MAX_DELAY_MS: '',
    });

    expect(result.PORT).toBe(3000);
    expect(result.FRONTEND_URL).toBe('http://localhost:5173');
    expect(result.PAYMENT_POLL_MAX_ATTEMPTS).toBe(6);
    expect(result.PAYMENT_POLL_BASE_DELAY_MS).toBe(500);
    expect(result.PAYMENT_POLL_MAX_DELAY_MS).toBe(8000);
  });

  it('returns undefined for non-string or whitespace-only optional strings', () => {
    const result = validateEnv({
      ...validBase,
      PAYMENT_GATEWAY_URL: 12345,
      PAYMENT_PUBLIC_KEY: '   ',
      PAYMENT_PRIVATE_KEY: null,
      PAYMENT_INTEGRITY_SECRET: '',
      PAYMENT_EVENTS_SECRET: {},
    });

    expect(result.PAYMENT_GATEWAY_URL).toBeUndefined();
    expect(result.PAYMENT_PUBLIC_KEY).toBeUndefined();
    expect(result.PAYMENT_PRIVATE_KEY).toBeUndefined();
    expect(result.PAYMENT_INTEGRITY_SECRET).toBeUndefined();
    expect(result.PAYMENT_EVENTS_SECRET).toBeUndefined();
  });

  it.each([undefined, '', '   ', 123])(
    'throws when DATABASE_URL is missing or blank (%p)',
    (badUrl) => {
      expect(() => validateEnv({ DATABASE_URL: badUrl })).toThrow(
        'DATABASE_URL is required and must be a non-empty string',
      );
    },
  );

  it.each(['0', '-1', '70000', 'abc', '3000.5'])(
    'throws when PORT is invalid (%p)',
    (badPort) => {
      expect(() => validateEnv({ ...validBase, PORT: badPort })).toThrow(
        'PORT must be a valid TCP port',
      );
    },
  );

  it.each(['0', '-5', 'abc', 1.5])(
    'throws when PAYMENT_POLL_MAX_ATTEMPTS is not a positive integer (%p)',
    (badValue) => {
      expect(() =>
        validateEnv({ ...validBase, PAYMENT_POLL_MAX_ATTEMPTS: badValue }),
      ).toThrow('PAYMENT_POLL_MAX_ATTEMPTS must be a positive integer');
    },
  );

  it.each(['0', '-10', 'not-a-number', 2.25])(
    'throws when PAYMENT_POLL_BASE_DELAY_MS or PAYMENT_POLL_MAX_DELAY_MS is invalid (%p)',
    (badValue) => {
      expect(() =>
        validateEnv({ ...validBase, PAYMENT_POLL_BASE_DELAY_MS: badValue }),
      ).toThrow('PAYMENT_POLL_BASE_DELAY_MS must be a positive integer');

      expect(() =>
        validateEnv({ ...validBase, PAYMENT_POLL_MAX_DELAY_MS: badValue }),
      ).toThrow('PAYMENT_POLL_MAX_DELAY_MS must be a positive integer');
    },
  );
});
