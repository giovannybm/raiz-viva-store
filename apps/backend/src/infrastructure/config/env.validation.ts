export interface ValidatedEnv {
  DATABASE_URL: string;
  PORT: number;
  FRONTEND_URL: string;
  [key: string]: unknown;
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

  return {
    ...config,
    DATABASE_URL: databaseUrl.trim(),
    PORT: parsedPort,
    FRONTEND_URL: frontendUrl,
  };
}
