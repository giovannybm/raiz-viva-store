export interface ValidatedEnv {
  DATABASE_URL: string;
  PORT: number;
  FRONTEND_URL: string;
  PAYMENT_GATEWAY_URL?: string;
  PAYMENT_PUBLIC_KEY?: string;
  PAYMENT_PRIVATE_KEY?: string;
  PAYMENT_INTEGRITY_SECRET?: string;
  PAYMENT_EVENTS_SECRET?: string;
  PAYMENT_POLL_MAX_ATTEMPTS: number;
  PAYMENT_POLL_BASE_DELAY_MS: number;
  PAYMENT_POLL_MAX_DELAY_MS: number;
  [key: string]: unknown;
}

function parseOptionalTrimmedString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parsePositiveIntegerWithDefault(
  raw: unknown,
  defaultValue: number,
  envKey: string,
): number {
  if (raw === undefined || raw === null || raw === '') {
    return defaultValue;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(
      `Invalid environment configuration: ${envKey} must be a positive integer (received "${String(raw)}").`,
    );
  }

  return parsed;
}

export function validateEnv(config: Record<string, unknown>): ValidatedEnv {
  const databaseUrl = config.DATABASE_URL;

  if (typeof databaseUrl !== 'string' || databaseUrl.trim().length === 0) {
    throw new Error(
      'Invalid environment configuration: DATABASE_URL is required and must be a non-empty string.',
    );
  }

  const rawPort = config.PORT;
  const parsedPort =
    rawPort === undefined || rawPort === '' ? 3000 : Number(rawPort);

  if (!Number.isInteger(parsedPort) || parsedPort <= 0 || parsedPort > 65535) {
    throw new Error(
      `Invalid environment configuration: PORT must be a valid TCP port (received "${String(rawPort)}").`,
    );
  }

  const rawFrontendUrl = config.FRONTEND_URL;
  const frontendUrl =
    typeof rawFrontendUrl === 'string' && rawFrontendUrl.trim().length > 0
      ? rawFrontendUrl.trim()
      : 'http://localhost:5173';

  const paymentPollMaxAttempts = parsePositiveIntegerWithDefault(
    config.PAYMENT_POLL_MAX_ATTEMPTS,
    6,
    'PAYMENT_POLL_MAX_ATTEMPTS',
  );
  const paymentPollBaseDelayMs = parsePositiveIntegerWithDefault(
    config.PAYMENT_POLL_BASE_DELAY_MS,
    500,
    'PAYMENT_POLL_BASE_DELAY_MS',
  );
  const paymentPollMaxDelayMs = parsePositiveIntegerWithDefault(
    config.PAYMENT_POLL_MAX_DELAY_MS,
    8000,
    'PAYMENT_POLL_MAX_DELAY_MS',
  );

  return {
    ...config,
    DATABASE_URL: databaseUrl.trim(),
    PORT: parsedPort,
    FRONTEND_URL: frontendUrl,
    PAYMENT_GATEWAY_URL: parseOptionalTrimmedString(config.PAYMENT_GATEWAY_URL),
    PAYMENT_PUBLIC_KEY: parseOptionalTrimmedString(config.PAYMENT_PUBLIC_KEY),
    PAYMENT_PRIVATE_KEY: parseOptionalTrimmedString(config.PAYMENT_PRIVATE_KEY),
    PAYMENT_INTEGRITY_SECRET: parseOptionalTrimmedString(
      config.PAYMENT_INTEGRITY_SECRET,
    ),
    PAYMENT_EVENTS_SECRET: parseOptionalTrimmedString(
      config.PAYMENT_EVENTS_SECRET,
    ),
    PAYMENT_POLL_MAX_ATTEMPTS: paymentPollMaxAttempts,
    PAYMENT_POLL_BASE_DELAY_MS: paymentPollBaseDelayMs,
    PAYMENT_POLL_MAX_DELAY_MS: paymentPollMaxDelayMs,
  };
}
