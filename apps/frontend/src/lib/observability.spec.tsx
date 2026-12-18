import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Faro } from '@grafana/faro-web-sdk';
import { ErrorBoundary } from '@/components/layout/ErrorBoundary';
import { createAppStore } from '@/store';
import { resetFilters } from '@/store/slices/catalog.slice';
import { openCheckout, setCheckoutStep } from '@/store/slices/checkout.slice';
import {
  captureFrontendError,
  initFrontendObservability,
  resetFrontendObservabilityForTest,
  sanitizeEventAttributes,
  trackProductEvent,
} from './observability';

describe('Frontend Observability (Grafana Faro & ErrorBoundary)', () => {
  afterEach(() => {
    resetFrontendObservabilityForTest();
    vi.restoreAllMocks();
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

  it('stays no-op when VITE_FARO_COLLECTOR_URL is unset', () => {
    const initializer = vi.fn();
    expect(initFrontendObservability('', 'sandbox', initializer)).toBeNull();
    expect(initializer).not.toHaveBeenCalled();
    expect(() => trackProductEvent('product_viewed', { slug: 'matcha' })).not.toThrow();
    expect(() => captureFrontendError(new Error('boom'))).not.toThrow();
  });

  it('tracks checkout progress only on forward transitions, with no draft data', () => {
    const pushEvent = vi.fn();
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
    const pushEvent = vi.fn();
    const pushError = vi.fn();
    const fakeFaro = { api: { pushEvent, pushError } } as unknown as Faro;
    const initializer = vi.fn(() => fakeFaro);

    initFrontendObservability('https://grafana.giobadillo.dev/collect', 'sandbox', initializer);
    expect(initializer).toHaveBeenCalledTimes(1);

    trackProductEvent('cart_item_added', { productId: 'p-1', quantity: 1, cardToken: 'tok_x' });
    expect(pushEvent).toHaveBeenCalledWith('cart_item_added', {
      productId: 'p-1',
      quantity: '1',
    });

    vi.spyOn(console, 'error').mockImplementation(() => {});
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
