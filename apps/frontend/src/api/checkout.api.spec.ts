import { jest } from '@jest/globals';
import { stubGlobal, unstubAllGlobals, stubEnv, unstubAllEnvs } from '@/test/stubs';
import type { CreateCheckoutRequestDto } from '@raiz-viva/shared';
import {
  extractCompensationPending,
  getAcceptanceTokens,
  getTransactionStatus,
  submitCheckout,
} from './checkout.api';

const VALID_TX_RESPONSE = {
  transactionId: '11111111-1111-4111-8111-111111111111',
  reference: 'RV-TEST-0001',
  gatewayTransactionId: 'gw_tx_1001',
  status: 'APPROVED',
  statusMessage: 'Aprobada',
  currency: 'COP',
  subtotalCents: 6500000,
  baseFeeCents: 350000,
  shippingFeeCents: 800000,
  totalAmountCents: 7650000,
  customer: {
    fullName: 'Sofía Vargas',
    email: 'sofia@raizviva.co',
    phone: '+573001234567',
  },
  delivery: {
    address: 'Calle 72 # 10-34',
    city: 'Bogotá',
    department: 'Cundinamarca',
    postalCode: '110221',
    notes: null,
    status: 'CONFIRMED',
  },
  items: [
    {
      productId: '22222222-2222-4222-8222-222222222222',
      productName: 'Aceite de Coco Orgánico',
      productSlug: 'aceite-de-coco-organico',
      quantity: 1,
      unitPriceCents: 6500000,
      lineTotalCents: 6500000,
    },
  ],
  createdAt: '2026-12-17T12:00:00.000Z',
  updatedAt: '2026-12-17T12:00:05.000Z',
};

describe('checkout.api', () => {
  beforeEach(() => {
    stubEnv('VITE_API_BASE_URL', '/api/v1');
  });

  afterEach(() => {
    unstubAllGlobals();
    unstubAllEnvs();
  });

  it('fetches and validates acceptance tokens from /checkout/acceptance', async () => {
    const payload = {
      acceptanceToken: 'acc_tok_123',
      acceptancePermalink: 'https://sandbox.gateway.test/terms',
      personalDataAuthToken: 'pers_tok_456',
      personalDataAuthPermalink: 'https://sandbox.gateway.test/privacy',
    };
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(payload), { status: 200 }),
    );
    stubGlobal('fetch', fetchMock);

    const result = await getAcceptanceTokens();

    expect(result).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/checkout/acceptance',
      expect.any(Object),
    );
  });

  it('submits checkout with Idempotency-Key and Content-Type headers', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(VALID_TX_RESPONSE), { status: 201 }),
    );
    stubGlobal('fetch', fetchMock);

    const requestPayload: CreateCheckoutRequestDto = {
      items: [
        {
          productId: '22222222-2222-4222-8222-222222222222',
          quantity: 1,
        },
      ],
      customer: {
        email: 'sofia@raizviva.co',
        fullName: 'Sofía Vargas',
        phone: '+573001234567',
      },
      delivery: {
        address: 'Calle 72 # 10-34',
        city: 'Bogotá',
        department: 'Cundinamarca',
        postalCode: '110221',
      },
      cardToken: 'tok_test_12345',
      installments: 1,
      acceptanceToken: 'acc_tok_123',
      acceptPersonalAuth: 'pers_tok_456',
    };

    const idempotencyKey = '33333333-3333-4333-8333-333333333333';
    const result = await submitCheckout(requestPayload, idempotencyKey);

    expect(result.transactionId).toBe(VALID_TX_RESPONSE.transactionId);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/checkout');
    expect(init.method).toBe('POST');
    const headers = new Headers(init.headers);
    expect(headers.get('Idempotency-Key')).toBe(idempotencyKey);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual(requestPayload);
  });

  it('URL-encodes transactionId in getTransactionStatus', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(VALID_TX_RESPONSE), { status: 200 }),
    );
    stubGlobal('fetch', fetchMock);

    const result = await getTransactionStatus('tx/with space');

    expect(result.status).toBe('APPROVED');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/transactions/tx%2Fwith%20space',
      expect.any(Object),
    );
  });

  it('extractCompensationPending handles null, primitives, missing fields, and optional productId', () => {
    expect(extractCompensationPending(null)).toBeNull();
    expect(extractCompensationPending(undefined)).toBeNull();
    expect(extractCompensationPending('COMPENSATION_PENDING')).toBeNull();
    expect(extractCompensationPending(42)).toBeNull();
    expect(
      extractCompensationPending({
        compensationStatus: 'COMPENSATION_PENDING',
        transactionId: '',
      }),
    ).toBeNull();
    expect(
      extractCompensationPending({
        compensationStatus: 'OTHER',
        transactionId: 'tx-1',
      }),
    ).toBeNull();

    expect(
      extractCompensationPending({
        compensationStatus: 'COMPENSATION_PENDING',
        transactionId: 'tx-no-product',
        productId: '',
      }),
    ).toEqual({
      compensationStatus: 'COMPENSATION_PENDING',
      transactionId: 'tx-no-product',
    });

    expect(
      extractCompensationPending({
        compensationStatus: 'COMPENSATION_PENDING',
        transactionId: 'tx-with-product',
        productId: 'prod-123',
      }),
    ).toEqual({
      compensationStatus: 'COMPENSATION_PENDING',
      transactionId: 'tx-with-product',
      productId: 'prod-123',
    });
  });
});
