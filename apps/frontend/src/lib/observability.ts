import { getWebInstrumentations, initializeFaro, type Faro } from '@grafana/faro-web-sdk';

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

let faroInstance: Faro | null = null;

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
  collectorUrl: string | undefined = import.meta.env.VITE_FARO_COLLECTOR_URL,
  environment: string | undefined = import.meta.env.VITE_PAYMENT_ENV,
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
