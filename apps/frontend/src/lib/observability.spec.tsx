import { jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import { TransportItemType, type Faro } from '@grafana/faro-web-sdk';
import { ErrorBoundary } from '@/components/layout/ErrorBoundary';
import { createAppStore } from '@/store';
import { resetFilters } from '@/store/slices/catalog.slice';
import { openCheckout, setCheckoutStep } from '@/store/slices/checkout.slice';
import {
  captureFrontendError,
  initFrontendObservability,
  resetFrontendObservabilityForTest,
  sanitizeEventAttributes,
  sanitizeFaroItem,
  trackProductEvent,
} from './observability';

describe('Frontend Observability (Grafana Faro & ErrorBoundary)', () => {
  afterEach(() => {
    resetFrontendObservabilityForTest();
    jest.restoreAllMocks();
  });

  it('strips PCI and PII keys and PAN-like values from product event attributes', () => {
    expect(
      sanitizeEventAttributes({
        productId: 'prod-1',
        quantity: 2,
        cardNumber: '4242424242424242',
        cvc: '123',
        email: 'user@example.com',
        note: 'Ref 4242 4242 4242 4242',
      }),
    ).toEqual({
      productId: 'prod-1',
      quantity: '2',
      note: 'Ref [REDACTED]',
    });
  });

  it('strips URLs, user metadata and free-form text before sending RUM', () => {
    const meta = {
      page: { url: 'https://example.test/?token=secret' },
      user: { email: 'customer@example.com' },
      session: { id: 'session-123', attributes: { isSampled: 'true', address: 'Calle 52' } },
    };
    const timestamp = new Date().toISOString();
    const event = sanitizeFaroItem({ type: TransportItemType.EVENT, meta, payload: {
      name: 'checkout_outcome', timestamp, attributes: { status: 'APPROVED', direccion: 'Calle 52', token: 'secret' },
    } });
    expect(event?.payload).toEqual({ name: 'checkout_outcome', timestamp, attributes: { status: 'APPROVED' } });
    expect(event?.meta.session).toEqual({ id: 'session-123', attributes: { isSampled: 'true' } });
    const notSampled = sanitizeFaroItem({ type: TransportItemType.EVENT,
      meta: { session: { id: 'session-123', attributes: { isSampled: 'false' } } },
      payload: { name: 'cart_item_added', timestamp },
    });
    expect(notSampled?.meta.session).toEqual({ id: 'session-123' });
    const error = sanitizeFaroItem({ type: TransportItemType.EXCEPTION, meta, payload: {
      timestamp, type: 'TypeError', value: 'Calle 52', context: { email: 'customer@example.com' },
    } });
    expect(error?.payload).toEqual({ timestamp, type: 'BrowserError', value: '[REDACTED]' });
    expect(JSON.stringify({ event, error })).not.toMatch(/Calle|customer@example|example.test|secret/);
    const vital = sanitizeFaroItem({ type: TransportItemType.MEASUREMENT, meta, payload: {
      timestamp, type: 'web-vitals', values: { lcp: 420, cls: 0.02, other: 123456 },
    } });
    expect(vital?.payload).toEqual({ timestamp, type: 'web-vitals', values: { lcp: 420, cls: 0.02 } });
    expect(sanitizeFaroItem({ type: TransportItemType.EVENT, meta, payload: {
      name: 'unexpected', timestamp,
    } })).toBeNull();
  });

  it('stays no-op when VITE_FARO_COLLECTOR_URL is unset', () => {
    const initializer = jest.fn<typeof import('@grafana/faro-web-sdk').initializeFaro>();
    expect(initFrontendObservability('', 'sandbox', initializer)).toBeNull();
    expect(initializer).not.toHaveBeenCalled();
    expect(() => trackProductEvent('product_viewed', { slug: 'matcha' })).not.toThrow();
    expect(() => captureFrontendError(new Error('boom'))).not.toThrow();
  });

  it('tracks checkout progress only on forward transitions, with no draft data', () => {
    const pushEvent = jest.fn();
    initFrontendObservability('https://example.com/collect', 'test', () => (
      { api: { pushEvent } } as unknown as Faro
    ));
    const store = createAppStore([], null);

    store.dispatch(resetFilters());
    store.dispatch(openCheckout());
    store.dispatch(setCheckoutStep(2));
    store.dispatch(setCheckoutStep(3));
    store.dispatch(setCheckoutStep(3));
    store.dispatch(setCheckoutStep(2));

    expect(pushEvent.mock.calls).toEqual([
      ['catalog_filtered', {}],
      ['checkout_opened', {}],
      ['checkout_step_completed', { step: '1' }],
      ['checkout_step_completed', { step: '2' }],
    ]);
  });

  it('initializes Faro and forwards sanitized product events and React ErrorBoundary crashes', () => {
    const pushEvent = jest.fn();
    const pushError = jest.fn();
    const fakeFaro = { api: { pushEvent, pushError } } as unknown as Faro;
    const initializer = jest.fn(() => fakeFaro);

    initFrontendObservability('https://grafana.giobadillo.dev/collect', 'sandbox', initializer);
    expect(initializer).toHaveBeenCalledTimes(1);

    trackProductEvent('cart_item_added', { productId: 'p-1', quantity: 1, cardToken: 'tok_x' });
    expect(pushEvent).toHaveBeenCalledWith('cart_item_added', {
      productId: 'p-1',
      quantity: '1',
    });

    jest.spyOn(console, 'error').mockImplementation(() => {});
    function BrokenChild(): never {
      throw new Error('UI crash test');
    }

    render(
      <ErrorBoundary>
        <BrokenChild />
      </ErrorBoundary>,
    );

    expect(screen.getByText('Ocurrió un error inesperado')).toBeInTheDocument();
    expect(pushError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'UI crash test' }),
      expect.objectContaining({ context: expect.any(Object) }),
    );
  });
});
