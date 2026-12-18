import { viteEnv } from '@/lib/vite-env';
import { stripCardDigits } from '@/lib/card-validation';

export type CardTokenizationErrorCode = 'CONFIG_MISSING' | 'INVALID_CARD' | 'NETWORK';

export class CardTokenizationError extends Error {
  readonly code: CardTokenizationErrorCode;

  constructor(code: CardTokenizationErrorCode, message: string) {
    super(message);
    this.name = 'CardTokenizationError';
    this.code = code;
  }
}

export interface TokenizeCardInput {
  number: string;
  cvc: string;
  expMonth: string;
  expYear: string;
  cardHolder: string;
}

export interface TokenizeCardResult {
  token: string;
  brand?: string;
  lastFour?: string;
}

interface GatewayTokenResponse {
  data?: {
    id?: unknown;
    brand?: unknown;
    last_four?: unknown;
  };
}

const INVALID_CARD_MESSAGE =
  'No pudimos validar los datos de tu tarjeta. Verifica el número, vencimiento y CVC e intenta de nuevo.';
const NETWORK_ERROR_MESSAGE =
  'Tuvimos un problema de conexión al procesar tu pago. Verifica tu conexión o intenta nuevamente.';
const CONFIG_MISSING_MESSAGE =
  'La configuración de la pasarela de pagos no está disponible en este momento.';

function resolveGatewayConfig(): { baseUrl: string; publicKey: string } {
  const rawUrl = viteEnv.VITE_PAYMENT_GATEWAY_URL;
  const rawKey = viteEnv.VITE_PAYMENT_PUBLIC_KEY;

  const baseUrl =
    typeof rawUrl === 'string' ? rawUrl.trim().replace(/\/+$/, '') : '';
  const publicKey = typeof rawKey === 'string' ? rawKey.trim() : '';

  if (baseUrl.length === 0 || publicKey.length === 0) {
    throw new CardTokenizationError('CONFIG_MISSING', CONFIG_MISSING_MESSAGE);
  }

  return { baseUrl, publicKey };
}

/**
 * Browser-direct PCI-safe card tokenization against the configured external payment gateway.
 * Raw PAN and CVC travel directly over TLS to the gateway and are never logged or sent to the backend.
 */
export async function tokenizeCard(
  input: TokenizeCardInput,
): Promise<TokenizeCardResult> {
  const { baseUrl, publicKey } = resolveGatewayConfig();

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/tokens/cards`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publicKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        number: stripCardDigits(input.number),
        cvc: input.cvc.trim(),
        exp_month: input.expMonth.trim(),
        exp_year: input.expYear.trim(),
        card_holder: input.cardHolder.trim(),
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new CardTokenizationError('NETWORK', NETWORK_ERROR_MESSAGE);
  }

  if (response.status === 400 || response.status === 422) {
    throw new CardTokenizationError('INVALID_CARD', INVALID_CARD_MESSAGE);
  }

  if (!response.ok) {
    throw new CardTokenizationError('NETWORK', NETWORK_ERROR_MESSAGE);
  }

  let parsed: GatewayTokenResponse | null = null;
  try {
    parsed = (await response.json()) as GatewayTokenResponse;
  } catch {
    throw new CardTokenizationError('NETWORK', NETWORK_ERROR_MESSAGE);
  }

  const token =
    parsed?.data && typeof parsed.data.id === 'string' && parsed.data.id.trim().length > 0
      ? parsed.data.id.trim()
      : null;

  if (!token) {
    throw new CardTokenizationError('INVALID_CARD', INVALID_CARD_MESSAGE);
  }

  return {
    token,
    ...(typeof parsed?.data?.brand === 'string' && parsed.data.brand.length > 0
      ? { brand: parsed.data.brand }
      : {}),
    ...(typeof parsed?.data?.last_four === 'string' && parsed.data.last_four.length > 0
      ? { lastFour: parsed.data.last_four }
      : {}),
  };
}
