import { viteEnv } from '@/lib/vite-env';
import {
  getWebInstrumentations, initializeFaro, TransportItemType,
  type EventEvent, type ExceptionEvent, type Faro, type MeasurementEvent, type TransportItem,
} from '@grafana/faro-web-sdk';

export type ProductEventName =
  | 'product_viewed'
  | 'quick_view_opened'
  | 'catalog_filtered'
  | 'cart_item_added'
  | 'cart_item_removed'
  | 'cart_quantity_updated'
  | 'checkout_opened'
  | 'checkout_step_completed'
  | 'checkout_outcome';

const FORBIDDEN_ATTR_KEY =
  /(card|pan|cvc|cvv|token|email|phone|address|secret|password|holder|exp)/i;
const PAN_DIGITS = /\b(?:\d[ -]*?){13,19}\b/g;

const SAFE_EVENTS = new Set<string>([
  'session_start', 'session_resume', 'session_extend', 'product_viewed', 'quick_view_opened',
  'catalog_filtered', 'cart_item_added', 'cart_item_removed', 'cart_quantity_updated',
  'checkout_opened', 'checkout_step_completed', 'checkout_outcome',
]);
const PAYMENT_STATES = new Set(['PENDING', 'APPROVED', 'DECLINED', 'ERROR', 'VOIDED']);
const VITALS = ['lcp', 'inp', 'cls', 'fcp', 'ttfb'] as const;
let faroInstance: Faro | null = null;

/** The public collector gets aggregate signals, not browser URLs, identifiers tied to an order, or error text. */
export function sanitizeFaroItem(item: TransportItem): TransportItem | null {
  const sessionId = item.meta.session?.id;
  // Faro's next hook uses this flag to keep sampled events and removes it before transmission.
  const isSampled = item.meta.session?.attributes?.['isSampled'] === 'true';
  const meta = {
    app: { name: 'raiz-viva-frontend', version: '1.0.0' },
    session: sessionId && /^[\w-]{8,64}$/.test(sessionId)
      ? { id: sessionId, ...(isSampled ? { attributes: { isSampled: 'true' } } : {}) }
      : undefined,
    browser: { mobile: item.meta.browser?.mobile === true },
  };
  if (item.type === TransportItemType.EVENT) {
    const { name, timestamp, attributes } = item.payload as EventEvent;
    if (!SAFE_EVENTS.has(name)) return null;
    const safe: Record<string, string> = {};
    if (name === 'checkout_step_completed' && /^(1|2)$/.test(attributes?.step ?? '')) safe.step = attributes!.step!;
    if (name === 'checkout_outcome' && PAYMENT_STATES.has(attributes?.status ?? '')) safe.status = attributes!.status!;
    return { type: item.type, meta, payload: { name, timestamp, attributes: safe } };
  }
  if (item.type === TransportItemType.MEASUREMENT) {
    const { type, timestamp, values } = item.payload as MeasurementEvent;
    if (type !== 'web-vitals') return null;
    const safe: Record<string, number> = {};
    for (const key of VITALS) {
      const value = values[key];
      if (typeof value === 'number' && Number.isFinite(value)) safe[key] = value;
    }
    return Object.keys(safe).length ? { type: item.type, meta, payload: { type, timestamp, values: safe } } : null;
  }
  if (item.type === TransportItemType.EXCEPTION) {
    const { timestamp } = item.payload as ExceptionEvent;
    return { type: item.type, meta, payload: { timestamp, type: 'BrowserError', value: '[REDACTED]' } };
  }
  return null;
}

export function sanitizeEventAttributes(
  attributes?: Record<string, string | number | boolean | undefined>,
): Record<string, string> {
  if (!attributes) return {};
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || FORBIDDEN_ATTR_KEY.test(key)) continue;
    clean[key] = String(value).replace(PAN_DIGITS, '[REDACTED]');
  }
  return clean;
}

export function initFrontendObservability(
  collectorUrl: string | undefined = viteEnv.VITE_FARO_COLLECTOR_URL,
  environment: string | undefined = viteEnv.VITE_PAYMENT_ENV,
  initializer: typeof initializeFaro = initializeFaro,
): Faro | null {
  const url = collectorUrl?.trim();
  if (!url) {
    return null;
  }

  faroInstance = initializer({
    url,
    app: {
      name: 'raiz-viva-frontend',
      version: '1.0.0',
      environment: environment?.trim() || 'development',
    },
    instrumentations: [...getWebInstrumentations({ captureConsole: false })],
    beforeSend: sanitizeFaroItem,
  });

  return faroInstance;
}

export function trackProductEvent(
  name: ProductEventName,
  attributes?: Record<string, string | number | boolean | undefined>,
): void {
  if (!faroInstance) return;
  faroInstance.api.pushEvent(name, sanitizeEventAttributes(attributes));
}

export function captureFrontendError(
  error: Error,
  context?: Record<string, string>,
): void {
  if (!faroInstance) return;
  faroInstance.api.pushError(error, {
    context: sanitizeEventAttributes(context),
  });
}

export function resetFrontendObservabilityForTest(): void {
  faroInstance = null;
}
