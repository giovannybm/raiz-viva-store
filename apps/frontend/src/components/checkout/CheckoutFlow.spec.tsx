import { jest } from '@jest/globals';
import { stubGlobal, unstubAllGlobals, stubEnv, unstubAllEnvs } from '@/test/stubs';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import {
  BASE_FEE_CENTS,
  SHIPPING_FEE_CENTS,
  TransactionStatus,
  type AcceptanceTokensDto,
  type CheckoutResultDto,
  type ProductDto,
} from '@raiz-viva/shared';
import { App } from '@/App';
import { formatCOP } from '@/lib/format-currency';
import { isValidUuidV4 } from '@/lib/uuid';
import { createAppStore } from '@/store';
import type { CartIntentItem } from '@/store/cart-persistence';
import {
  CHECKOUT_STORAGE_KEY,
  loadPersistedCheckout,
  type PersistedCheckoutDraft,
} from '@/store/checkout-persistence';
import { fetchCatalog } from '@/store/slices/catalog.slice';

const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';
const TX_APPROVED_ID = '22222222-2222-4222-8222-222222222222';
const TX_DECLINED_ID = '33333333-3333-4333-8333-333333333333';
const TX_PENDING_ID = '44444444-4444-4444-8444-444444444444';
const TX_COMP_ID = '55555555-5555-4555-8555-555555555555';
const SEED_IDEMPOTENCY_KEY = '66666666-6666-4666-8666-666666666666';

const GATEWAY_URL = 'https://sandbox.gateway.test/v1';
const GATEWAY_PUBLIC_KEY = 'pub_test_gateway_key_123';

const TEST_PRODUCT: ProductDto = {
  id: PRODUCT_ID,
  slug: 'ashwagandha-ksm66',
  name: 'Ashwagandha KSM-66 Orgánica',
  description: 'Extracto estandarizado de raíz adaptógena para equilibrio diario.',
  category: 'Adaptógenos',
  certifications: ['Orgánico USDA', 'Vegano'],
  activeIngredients: 'Extracto de raíz de Withania somnifera 600 mg',
  dosage: 'Tomar 1 cápsula en la mañana con agua.',
  batchNumber: 'RV-2026-01',
  presentation: '60 cápsulas',
  imageUrl: '/images/products/ashwagandha-ksm66.svg',
  priceCents: 8_900_000, // $89.000 COP
  stock: 8,
};

const ACCEPTANCE_TOKENS: AcceptanceTokensDto = {
  acceptanceToken: 'acc_token_valid_001',
  acceptancePermalink: 'https://legal.gateway.test/terms',
  personalDataAuthToken: 'pers_token_valid_001',
  personalDataAuthPermalink: 'https://legal.gateway.test/privacy',
};

function buildCheckoutResult(
  overrides: Partial<CheckoutResultDto> = {},
): CheckoutResultDto {
  const subtotalCents = TEST_PRODUCT.priceCents;
  const totalAmountCents = subtotalCents + BASE_FEE_CENTS + SHIPPING_FEE_CENTS;
  return {
    transactionId: TX_APPROVED_ID,
    reference: 'RV-TX-20261217-001',
    gatewayTransactionId: 'gw_tx_987654321',
    status: TransactionStatus.APPROVED,
    statusMessage: null,
    currency: 'COP',
    subtotalCents,
    baseFeeCents: BASE_FEE_CENTS,
    shippingFeeCents: SHIPPING_FEE_CENTS,
    totalAmountCents,
    customer: {
      fullName: 'María Camila Rojas',
      email: 'maria.rojas@ejemplo.co',
      phone: '3109876540',
    },
    delivery: {
      address: 'Calle 85 # 12-34, Apto 402',
      city: 'Bogotá',
      department: 'Cundinamarca',
      postalCode: '110221',
      notes: 'Dejar en portería',
      status: 'CONFIRMED',
    },
    items: [
      {
        productId: TEST_PRODUCT.id,
        productName: TEST_PRODUCT.name,
        productSlug: TEST_PRODUCT.slug,
        quantity: 1,
        unitPriceCents: TEST_PRODUCT.priceCents,
        lineTotalCents: TEST_PRODUCT.priceCents,
      },
    ],
    createdAt: '2026-12-17T19:00:00.000Z',
    updatedAt: '2026-12-17T19:00:02.000Z',
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderCheckoutApp(options?: {
  initialEntry?: string;
  preloadedCart?: CartIntentItem[];
  preloadedCheckout?: PersistedCheckoutDraft | null;
}) {
  const store = createAppStore(
    options?.preloadedCart ?? [{ productId: TEST_PRODUCT.id, quantity: 1 }],
    options?.preloadedCheckout ?? null,
  );
  store.dispatch(fetchCatalog.fulfilled([TEST_PRODUCT], 'seed-catalog', undefined));

  const view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[options?.initialEntry ?? '/cart']}>
        <App />
      </MemoryRouter>
    </Provider>,
  );

  return { store, ...view };
}

async function fillStep1Form(
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
  options?: { cardPreset?: 'approved' | 'declined' },
) {
  await user.type(
    within(dialog).getByLabelText(/nombre completo/i),
    'María Camila Rojas',
  );
  await user.type(
    within(dialog).getByLabelText(/correo electrónico/i),
    'maria.rojas@ejemplo.co',
  );
  await user.type(within(dialog).getByLabelText(/teléfono/i), '3109876540');
  await user.type(
    within(dialog).getByLabelText(/dirección de entrega/i),
    'Calle 85 # 12-34, Apto 402',
  );

  // Open searchable Departamento combobox, filter and choose Cundinamarca
  const deptTrigger = within(dialog).getByRole('combobox', {
    name: /departamento/i,
  });
  await user.click(deptTrigger);
  await user.type(
    within(dialog).getByPlaceholderText(/buscar departamento/i),
    'cundinamarca',
  );
  const cundinamarcaOption = await within(dialog).findByRole('option', {
    name: 'Cundinamarca',
  });
  await user.click(cundinamarcaOption);

  // Open cascading searchable Ciudad combobox, filter (accent-insensitive) and choose Chía
  const cityTrigger = within(dialog).getByRole('combobox', {
    name: /ciudad/i,
  });
  await user.click(cityTrigger);
  await user.type(
    within(dialog).getByPlaceholderText(/buscar ciudad/i),
    'chia',
  );
  const chiaOption = await within(dialog).findByRole('option', {
    name: 'Chía',
  });
  await user.click(chiaOption);

  // Fill card via Sandbox quick-fill accordion
  const sandboxTrigger = within(dialog).getByRole('button', {
    name: /tarjetas de prueba \(sandbox\)/i,
  });
  await user.click(sandboxTrigger);

  const presetButton = within(dialog).getByRole('button', {
    name:
      options?.cardPreset === 'declined'
        ? /rechazada •••• 4111/i
        : /aprobada •••• 4242/i,
  });
  await user.click(presetButton);

  // Wait for lazy acceptance checkboxes to appear and accept both
  const termsCheckbox = await within(dialog).findByRole('checkbox', {
    name: /acepto los términos y condiciones del comercio/i,
  });
  const personalCheckbox = within(dialog).getByRole('checkbox', {
    name: /autorizo el tratamiento de mis datos personales/i,
  });
  await user.click(termsCheckbox);
  await user.click(personalCheckbox);
}

describe('CheckoutModal End-to-End Behavioral Flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    stubEnv('VITE_API_BASE_URL', '/api/v1');
    stubEnv('VITE_PAYMENT_GATEWAY_URL', GATEWAY_URL);
    stubEnv('VITE_PAYMENT_PUBLIC_KEY', GATEWAY_PUBLIC_KEY);
    stubEnv('VITE_PAYMENT_ENV', 'sandbox');

    // jsdom shims for Radix UI Select / Scroll
    if (!Element.prototype.hasPointerCapture) {
      Element.prototype.hasPointerCapture = () => false;
    }
    if (!Element.prototype.releasePointerCapture) {
      Element.prototype.releasePointerCapture = () => undefined;
    }
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => undefined;
    }
  });

  afterEach(() => {
    unstubAllGlobals();
    unstubAllEnvs();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('validates Step 1, gates Sandbox accordion by VITE_PAYMENT_ENV, advances to Step 2, and preserves fields on Editar datos', async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/checkout/acceptance')) {
        return jsonResponse(ACCEPTANCE_TOKENS);
      }
      return jsonResponse({ items: [TEST_PRODUCT] });
    });
    stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    const { unmount } = renderCheckoutApp();

    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );

    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/checkout/acceptance',
        expect.anything(),
      );
    });

    // Sandbox helper visible in sandbox mode
    expect(
      within(dialog).getByRole('button', {
        name: /tarjetas de prueba \(sandbox\)/i,
      }),
    ).toBeInTheDocument();

    // Submitting empty Step 1 surfaces inline validation errors and blocks Step 2
    await user.click(
      within(dialog).getByRole('button', { name: /continuar al resumen/i }),
    );
    expect(
      within(dialog).getByText(/ingresa tu nombre completo/i),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/nombre completo/i)).toHaveFocus();
    expect(
      within(dialog).queryByText('Verifica antes de confirmar'),
    ).not.toBeInTheDocument();

    // Complete Step 1, including the controlled Radix installment select.
    await fillStep1Form(user, dialog);
    const installments = within(dialog).getByRole('combobox', { name: /cuotas/i });
    await user.click(installments);
    await user.click(await screen.findByRole('option', { name: '3 cuotas' }));
    await user.type(within(dialog).getByLabelText(/código postal/i), '110221');
    expect(loadPersistedCheckout()).toMatchObject({
      customer: { fullName: 'María Camila Rojas' },
      delivery: { department: 'Cundinamarca', postalCode: '110221' },
      installments: 3,
    });
    await user.click(
      within(dialog).getByRole('button', { name: /continuar al resumen/i }),
    );

    expect(
      await within(dialog).findByText('Verifica antes de confirmar'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/•••• 4242/)).toBeInTheDocument();

    // Click Editar datos -> returns to Step 1 with entered delivery and card preserved
    await user.click(
      within(dialog).getByRole('button', { name: 'Editar datos' }),
    );
    expect(
      await within(dialog).findByRole('heading', {
        name: 'Datos del cliente y envío',
      }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByLabelText(/nombre completo/i),
    ).toHaveValue('María Camila Rojas');
    expect(
      within(dialog).getByLabelText(/número de tarjeta/i),
    ).toHaveValue('4242 4242 4242 4242');

    unmount();

    // Simulate a fresh mount from disk in production: no raw card or legal consent is restored.
    stubEnv('VITE_PAYMENT_ENV', 'production');
    renderCheckoutApp({ preloadedCheckout: loadPersistedCheckout() });
    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );
    const prodDialog = within(await screen.findByRole('dialog'));
    expect(prodDialog.queryByRole('button', {
      name: /tarjetas de prueba \(sandbox\)/i,
    })).not.toBeInTheDocument();
    expect(prodDialog.getByLabelText(/nombre completo/i)).toHaveValue('María Camila Rojas');
    expect(prodDialog.getByRole('combobox', { name: /departamento/i })).toHaveTextContent('Cundinamarca');
    expect(prodDialog.getByRole('combobox', { name: /cuotas/i })).toHaveTextContent('3 cuotas');
    expect(prodDialog.getByLabelText(/código postal/i)).toHaveValue('110221');
    expect(prodDialog.getByLabelText(/número de tarjeta/i)).toHaveValue('');
    expect(prodDialog.getByLabelText(/cvc/i)).toHaveValue('');
    expect(await prodDialog.findByRole('checkbox', { name: /acepto los términos/i })).not.toBeChecked();
  });

  it('focuses invalid Radix, card and legal controls in order, and blocks until both consents are given', async () => {
    stubGlobal('fetch', jest.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith('/checkout/acceptance')
        ? jsonResponse(ACCEPTANCE_TOKENS)
        : jsonResponse({ items: [TEST_PRODUCT] }),
    ));
    const user = userEvent.setup();
    renderCheckoutApp({
      preloadedCheckout: {
        step: 1,
        customer: buildCheckoutResult().customer,
        delivery: { address: 'Calle 85 # 12-34', city: 'Bogotá', department: '' },
        installments: 1,
        maskedCard: null,
        idempotencyKey: SEED_IDEMPOTENCY_KEY,
        activeTransactionId: null,
      },
    });
    await user.click(screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }));
    const dialog = within(await screen.findByRole('dialog'));
    const submit = dialog.getByRole('button', { name: /continuar al resumen/i });
    const department = dialog.getByRole('combobox', { name: /departamento/i });
    const terms = await dialog.findByRole('checkbox', { name: /acepto los términos/i });
    const personal = dialog.getByRole('checkbox', { name: /autorizo el tratamiento/i });
    const cardNumber = dialog.getByLabelText(/número de tarjeta/i);

    await user.click(submit);
    expect(department).toHaveFocus();
    expect(department).toHaveAccessibleDescription(/selecciona un departamento/i);
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('option', { name: 'Cundinamarca' }));
    expect(department).not.toHaveAccessibleDescription();
    await user.click(dialog.getByRole('combobox', { name: /ciudad/i }));
    await user.click(await dialog.findByRole('option', { name: 'Chía' }));

    const postalCode = dialog.getByLabelText(/código postal/i);
    await user.type(postalCode, '1'.repeat(21));
    await user.click(submit);
    expect(postalCode).toHaveFocus();
    expect(postalCode).toHaveAccessibleDescription(/no puede superar 20 caracteres/i);
    await user.clear(postalCode);
    await user.type(postalCode, ' '.repeat(21));

    await user.type(cardNumber, '4242424242424241');
    expect(cardNumber).toHaveValue('4242 4242 4242 4241');
    await user.click(submit);
    expect(cardNumber).toHaveFocus();
    expect(cardNumber).toHaveAccessibleDescription(/número de tarjeta válido/i);

    await user.click(dialog.getByRole('button', { name: /tarjetas de prueba \(sandbox\)/i }));
    await user.click(dialog.getByRole('button', { name: /aprobada •••• 4242/i }));
    expect(cardNumber).not.toHaveAccessibleDescription();
    await user.click(submit);
    expect(terms).toHaveFocus();
    await user.click(terms);
    await user.click(submit);
    expect(personal).toHaveFocus();
    expect(personal).toHaveAccessibleDescription(/debes aceptar los términos/i);
    expect(dialog.queryByText('Verifica antes de confirmar')).not.toBeInTheDocument();

    await user.click(personal);
    await user.click(submit);
    expect(await dialog.findByText('Verifica antes de confirmar')).toBeInTheDocument();
  });

  it('completes APPROVED checkout with strict PCI isolation, clears cart/storage, and refreshes catalog', async () => {
    const approvedResult = buildCheckoutResult();
    let tokenizeRequest: { url: string; headers: Headers; body: string } | null =
      null;
    let checkoutRequest: { url: string; headers: Headers; body: string } | null =
      null;
    let productsRefreshCount = 0;

    const fetchMock = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.endsWith('/checkout/acceptance')) {
          return jsonResponse(ACCEPTANCE_TOKENS);
        }
        if (url === `${GATEWAY_URL}/tokens/cards`) {
          tokenizeRequest = {
            url,
            headers: new Headers(init?.headers),
            body: String(init?.body ?? ''),
          };
          return jsonResponse({
            status: 'CREATED',
            data: {
              id: 'tok_test_approved_001',
              brand: 'VISA',
              last_four: '4242',
            },
          });
        }
        if (url.endsWith('/checkout') && init?.method === 'POST') {
          checkoutRequest = {
            url,
            headers: new Headers(init?.headers),
            body: String(init?.body ?? ''),
          };
          return jsonResponse(approvedResult, 201);
        }
        if (url.endsWith('/products')) {
          productsRefreshCount += 1;
          return jsonResponse({
            items: [{ ...TEST_PRODUCT, stock: TEST_PRODUCT.stock - 1 }],
            total: 1,
          });
        }
        return jsonResponse({}, 404);
      },
    );
    stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    const { store } = renderCheckoutApp();

    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );
    const dialog = await screen.findByRole('dialog');

    await fillStep1Form(user, dialog, { cardPreset: 'approved' });
    await user.click(
      within(dialog).getByRole('button', { name: /continuar al resumen/i }),
    );

    // Before submitting: assert PCI isolation in Redux and localStorage
    const preSubmitReduxJson = JSON.stringify(store.getState().checkout);
    const preSubmitStorage =
      window.sessionStorage.getItem(CHECKOUT_STORAGE_KEY) ?? '';
    expect(preSubmitReduxJson).not.toContain('4242424242424242');
    expect(preSubmitReduxJson).not.toContain('4242 4242 4242 4242');
    expect(preSubmitReduxJson).not.toContain('123');
    expect(preSubmitReduxJson).not.toContain('12/30');
    expect(preSubmitStorage).not.toContain('4242424242424242');
    expect(preSubmitStorage).not.toContain('4242 4242 4242 4242');
    expect(preSubmitStorage).not.toContain('123');

    await user.click(
      within(dialog).getByRole('button', { name: /confirmar y pagar/i }),
    );

    // Receipt renders authoritative backend data
    expect(
      await within(dialog).findByText('¡Gracias por tu pedido!'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(approvedResult.reference)).toBeInTheDocument();
    expect(
      within(dialog).getByText(approvedResult.gatewayTransactionId!),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(formatCOP(approvedResult.totalAmountCents)),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(TEST_PRODUCT.name)).toBeInTheDocument();
    expect(
      within(dialog).getByText(approvedResult.delivery.address),
    ).toBeInTheDocument();

    // Assert direct gateway tokenization request
    expect(tokenizeRequest).not.toBeNull();
    expect(tokenizeRequest!.headers.get('Authorization')).toBe(
      `Bearer ${GATEWAY_PUBLIC_KEY}`,
    );

    // Assert backend /checkout request PCI isolation & Idempotency-Key
    expect(checkoutRequest).not.toBeNull();
    const sentIdempotencyKey = checkoutRequest!.headers.get('Idempotency-Key');
    expect(sentIdempotencyKey).not.toBeNull();
    expect(isValidUuidV4(sentIdempotencyKey!)).toBe(true);

    const parsedCheckoutBody = JSON.parse(checkoutRequest!.body) as Record<
      string,
      unknown
    >;
    expect(parsedCheckoutBody.cardToken).toBe('tok_test_approved_001');
    expect(checkoutRequest!.body).not.toContain('4242424242424242');
    expect(checkoutRequest!.body).not.toContain('4242 4242 4242 4242');
    expect(checkoutRequest!.body).not.toContain('"cvc"');

    // Assert Redux cart cleared, checkout storage cleared, and catalog refreshed
    expect(store.getState().cart.items).toHaveLength(0);
    expect(window.sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();
    expect(JSON.stringify(store.getState().checkout)).not.toContain(
      'tok_test_approved_001',
    );
    await waitFor(() => {
      expect(productsRefreshCount).toBeGreaterThanOrEqual(1);
    });
  });

  it('preserves cart and delivery on DECLINED and rotates Idempotency-Key + wipes card on Intentar con otra tarjeta', async () => {
    const declinedResult = buildCheckoutResult({
      transactionId: TX_DECLINED_ID,
      reference: 'RV-TX-20261217-DEC',
      status: TransactionStatus.DECLINED,
      statusMessage: 'Fondos insuficientes en la tarjeta.',
      delivery: {
        address: 'Calle 85 # 12-34, Apto 402',
        city: 'Bogotá',
        department: 'Cundinamarca',
        postalCode: '110221',
        notes: 'Dejar en portería',
        status: 'CANCELLED',
      },
    });

    let firstIdempotencyKey: string | null = null;

    const fetchMock = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/checkout/acceptance')) {
          return jsonResponse(ACCEPTANCE_TOKENS);
        }
        if (url === `${GATEWAY_URL}/tokens/cards`) {
          return jsonResponse({
            status: 'CREATED',
            data: {
              id: 'tok_test_declined_001',
              brand: 'VISA',
              last_four: '4111',
            },
          });
        }
        if (url.endsWith('/checkout') && init?.method === 'POST') {
          firstIdempotencyKey = new Headers(init?.headers).get('Idempotency-Key');
          return jsonResponse(declinedResult, 201);
        }
        return jsonResponse({ items: [TEST_PRODUCT], total: 1 });
      },
    );
    stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    const { store } = renderCheckoutApp();

    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );
    const dialog = await screen.findByRole('dialog');

    await fillStep1Form(user, dialog, { cardPreset: 'declined' });
    await user.click(
      within(dialog).getByRole('button', { name: /continuar al resumen/i }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: /confirmar y pagar/i }),
    );

    expect(
      await within(dialog).findByRole('heading', { name: 'Pago no aprobado' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/fondos insuficientes en la tarjeta/i),
    ).toBeInTheDocument();

    // Cart and delivery draft remain intact
    expect(store.getState().cart.items).toHaveLength(1);
    expect(store.getState().checkout.customer.fullName).toBe(
      'María Camila Rojas',
    );
    expect(store.getState().checkout.delivery.city).toBe('Chía');
    expect(firstIdempotencyKey).not.toBeNull();
    expect(isValidUuidV4(firstIdempotencyKey!)).toBe(true);

    // Click Intentar con otra tarjeta -> rotates key, clears card fields, returns to Step 1
    await user.click(
      within(dialog).getByRole('button', { name: 'Intentar con otra tarjeta' }),
    );

    expect(
      await within(dialog).findByRole('heading', {
        name: 'Datos del cliente y envío',
      }),
    ).toBeInTheDocument();

    const rotatedKey = store.getState().checkout.idempotencyKey;
    expect(isValidUuidV4(rotatedKey)).toBe(true);
    expect(rotatedKey).not.toBe(firstIdempotencyKey);

    expect(within(dialog).getByLabelText(/número de tarjeta/i)).toHaveValue('');
    expect(within(dialog).getByLabelText(/cvc/i)).toHaveValue('');
    expect(within(dialog).getByLabelText(/nombre completo/i)).toHaveValue(
      'María Camila Rojas',
    );
  });

  it('auto-opens Step 3 on reload when activeTransactionId is persisted and resolves PENDING via Verificar estado', async () => {
    let statusCalls = 0;
    const pendingResult = buildCheckoutResult({
      transactionId: TX_PENDING_ID,
      reference: 'RV-TX-20261217-PND',
      status: TransactionStatus.PENDING,
      delivery: {
        address: 'Calle 85 # 12-34, Apto 402',
        city: 'Bogotá',
        department: 'Cundinamarca',
        postalCode: null,
        notes: null,
        status: 'PENDING',
      },
    });
    const approvedAfterCheck = buildCheckoutResult({
      transactionId: TX_PENDING_ID,
      reference: 'RV-TX-20261217-PND',
      status: TransactionStatus.APPROVED,
    });

    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/transactions/${TX_PENDING_ID}`)) {
        statusCalls += 1;
        return jsonResponse(
          statusCalls === 1 ? pendingResult : approvedAfterCheck,
        );
      }
      if (url.endsWith('/products')) {
        return jsonResponse({ items: [TEST_PRODUCT], total: 1 });
      }
      return jsonResponse({}, 404);
    });
    stubGlobal('fetch', fetchMock);

    const persistedDraft: PersistedCheckoutDraft = {
      step: 3,
      customer: {
        fullName: 'María Camila Rojas',
        email: 'maria.rojas@ejemplo.co',
        phone: '3001234567',
      },
      delivery: {
        address: 'Calle 85 # 12-34, Apto 402',
        city: 'Bogotá',
        department: 'Cundinamarca',
      },
      installments: 1,
      maskedCard: { brand: 'VISA', last4: '4242' },
      idempotencyKey: SEED_IDEMPOTENCY_KEY,
      activeTransactionId: TX_PENDING_ID,
    };

    const user = userEvent.setup();
    // Mount on catalog route '/' to prove root-mounted CheckoutModal recovers on any route
    const { store } = renderCheckoutApp({
      initialEntry: '/',
      preloadedCheckout: persistedDraft,
    });

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText('RV-TX-20261217-PND'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Tu pago está siendo verificado'),
    ).toBeInTheDocument();
    expect(statusCalls).toBe(1);

    await user.click(
      within(dialog).getByRole('button', { name: 'Verificar estado' }),
    );

    expect(
      await within(dialog).findByText('¡Gracias por tu pedido!'),
    ).toBeInTheDocument();
    expect(statusCalls).toBe(2);
    expect(store.getState().checkout.activeTransactionId).toBeNull();
    expect(store.getState().cart.items).toHaveLength(0);
  });

  it('handles 409 INSUFFICIENT_STOCK by refreshing catalog and showing Inventario actualizado', async () => {
    let productsRefreshCount = 0;

    const fetchMock = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/checkout/acceptance')) {
          return jsonResponse(ACCEPTANCE_TOKENS);
        }
        if (url === `${GATEWAY_URL}/tokens/cards`) {
          return jsonResponse({
            status: 'CREATED',
            data: { id: 'tok_test_stock_001', brand: 'VISA', last_four: '4242' },
          });
        }
        if (url.endsWith('/checkout') && init?.method === 'POST') {
          return jsonResponse(
            {
              code: 'INSUFFICIENT_STOCK',
              message: 'No hay suficientes unidades disponibles.',
            },
            409,
          );
        }
        if (url.endsWith('/products')) {
          productsRefreshCount += 1;
          return jsonResponse({
            items: [{ ...TEST_PRODUCT, stock: 0 }],
            total: 1,
          });
        }
        return jsonResponse({}, 404);
      },
    );
    stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderCheckoutApp();

    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );
    const dialog = await screen.findByRole('dialog');

    await fillStep1Form(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: /continuar al resumen/i }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: /confirmar y pagar/i }),
    );

    expect(
      await within(dialog).findByRole('heading', {
        name: 'Inventario actualizado',
      }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Revisar mi carrito' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(productsRefreshCount).toBeGreaterThanOrEqual(1);
    });
  });

  it('handles 409 COMPENSATION_PENDING by fetching reference via GET /transactions/:id, clearing checkout, and hiding retry CTA', async () => {
    let transactionLookupCalled = false;

    const fetchMock = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/checkout/acceptance')) {
          return jsonResponse(ACCEPTANCE_TOKENS);
        }
        if (url === `${GATEWAY_URL}/tokens/cards`) {
          return jsonResponse({
            status: 'CREATED',
            data: { id: 'tok_test_comp_001', brand: 'VISA', last_four: '4242' },
          });
        }
        if (url.endsWith('/checkout') && init?.method === 'POST') {
          return jsonResponse(
            {
              code: 'INSUFFICIENT_STOCK',
              message: 'Pago aprobado pero sin inventario disponible.',
              details: {
                productId: TEST_PRODUCT.id,
                transactionId: TX_COMP_ID,
                compensationStatus: 'COMPENSATION_PENDING',
              },
            },
            409,
          );
        }
        if (url.endsWith(`/transactions/${TX_COMP_ID}`)) {
          transactionLookupCalled = true;
          return jsonResponse(
            buildCheckoutResult({
              transactionId: TX_COMP_ID,
              reference: 'RV-TX-20261217-COMP',
            }),
          );
        }
        if (url.endsWith('/products')) {
          return jsonResponse({
            items: [{ ...TEST_PRODUCT, stock: 0 }],
            total: 1,
          });
        }
        return jsonResponse({}, 404);
      },
    );
    stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderCheckoutApp();

    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );
    const dialog = await screen.findByRole('dialog');

    await fillStep1Form(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: /continuar al resumen/i }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: /confirmar y pagar/i }),
    );

    expect(
      await within(dialog).findByRole('heading', {
        name: 'Pago recibido — Reembolso en proceso',
      }),
    ).toBeInTheDocument();
    expect(transactionLookupCalled).toBe(true);
    expect(
      within(dialog).getAllByText(/RV-TX-20261217-COMP/).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(dialog).getByRole('button', { name: 'Volver al catálogo' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', {
        name: /intentar con otra tarjeta/i,
      }),
    ).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(CHECKOUT_STORAGE_KEY)).toBeNull();
  });

  it.each([
    {
      status: TransactionStatus.ERROR,
      reference: 'RV-TX-20261217-ERR',
      message: 'Error temporal del procesador de pagos.',
    },
    {
      status: TransactionStatus.VOIDED,
      reference: 'RV-TX-20261217-VOD',
      message: 'Transacción anulada por la entidad emisora.',
    },
  ])(
    'handles $status terminal outcome in Step 3 with retry CTA preserving cart/delivery and rotating Idempotency-Key',
    async ({ status, reference, message }) => {
      let submittedKey: string | null = null;
      const terminalResult = buildCheckoutResult({
        transactionId: TX_DECLINED_ID,
        reference,
        status,
        statusMessage: message,
        delivery: {
          address: 'Calle 85 # 12-34, Apto 402',
          city: 'Bogotá',
          department: 'Cundinamarca',
          postalCode: '110221',
          notes: null,
          status: 'CANCELLED',
        },
      });

      const fetchMock = jest.fn(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.endsWith('/checkout/acceptance')) {
            return jsonResponse(ACCEPTANCE_TOKENS);
          }
          if (url === `${GATEWAY_URL}/tokens/cards`) {
            return jsonResponse({
              status: 'CREATED',
              data: { id: 'tok_test_term_001', brand: 'VISA', last_four: '4242' },
            });
          }
          if (url.endsWith('/checkout') && init?.method === 'POST') {
            submittedKey = new Headers(init?.headers).get('Idempotency-Key');
            return jsonResponse(terminalResult, 201);
          }
          return jsonResponse({ items: [TEST_PRODUCT], total: 1 });
        },
      );
      stubGlobal('fetch', fetchMock);

      const user = userEvent.setup();
      const { store } = renderCheckoutApp();

      await user.click(
        screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
      );
      const dialog = await screen.findByRole('dialog');

      await fillStep1Form(user, dialog);
      await user.click(
        within(dialog).getByRole('button', { name: /continuar al resumen/i }),
      );
      await user.click(
        within(dialog).getByRole('button', { name: /confirmar y pagar/i }),
      );

      expect(
        await within(dialog).findByRole('heading', { name: 'Pago no aprobado' }),
      ).toBeInTheDocument();
      expect(within(dialog).getByText(new RegExp(message))).toBeInTheDocument();
      expect(within(dialog).getByText(reference)).toBeInTheDocument();

      expect(store.getState().cart.items).toHaveLength(1);
      await user.click(
        within(dialog).getByRole('button', { name: 'Intentar con otra tarjeta' }),
      );

      expect(
        await within(dialog).findByRole('heading', {
          name: 'Datos del cliente y envío',
        }),
      ).toBeInTheDocument();
      expect(store.getState().checkout.idempotencyKey).not.toBe(submittedKey);
      expect(within(dialog).getByLabelText(/nombre completo/i)).toHaveValue(
        'María Camila Rojas',
      );
      expect(
        within(dialog).getByRole('combobox', { name: /ciudad/i }),
      ).toHaveTextContent('Chía');
    },
  );

  it.each([
    {
      label: 'INVALID_CARD (422)',
      gatewayStatus: 422,
      expectedText: /no pudimos validar los datos de tu tarjeta/i,
    },
    {
      label: 'NETWORK (500)',
      gatewayStatus: 500,
      expectedText: /tuvimos un problema de conexión al procesar tu pago/i,
    },
  ])(
    'surfaces tokenization $label error and preserves Step 1 form state on retry',
    async ({ gatewayStatus, expectedText }) => {
      const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/checkout/acceptance')) {
          return jsonResponse(ACCEPTANCE_TOKENS);
        }
        if (url === `${GATEWAY_URL}/tokens/cards`) {
          return jsonResponse({ error: 'gateway_error' }, gatewayStatus);
        }
        return jsonResponse({ items: [TEST_PRODUCT], total: 1 });
      });
      stubGlobal('fetch', fetchMock);

      const user = userEvent.setup();
      const { store } = renderCheckoutApp();

      await user.click(
        screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
      );
      const dialog = await screen.findByRole('dialog');

      await fillStep1Form(user, dialog);
      await user.click(
        within(dialog).getByRole('button', { name: /continuar al resumen/i }),
      );
      await user.click(
        within(dialog).getByRole('button', { name: /confirmar y pagar/i }),
      );

      expect(
        await within(dialog).findByText(expectedText),
      ).toBeInTheDocument();
      expect(store.getState().cart.items).toHaveLength(1);

      await user.click(
        within(dialog).getByRole('button', { name: 'Intentar con otra tarjeta' }),
      );
      expect(within(dialog).getByLabelText(/nombre completo/i)).toHaveValue(
        'María Camila Rojas',
      );
      expect(within(dialog).getByLabelText(/dirección de entrega/i)).toHaveValue(
        'Calle 85 # 12-34, Apto 402',
      );
    },
  );

  it('reuses the exact same Idempotency-Key when retrying after a POST /checkout transport failure', async () => {
    const sentKeys: string[] = [];
    let checkoutAttempts = 0;

    const fetchMock = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/checkout/acceptance')) {
          return jsonResponse(ACCEPTANCE_TOKENS);
        }
        if (url === `${GATEWAY_URL}/tokens/cards`) {
          return jsonResponse({
            status: 'CREATED',
            data: { id: 'tok_test_retry_001', brand: 'VISA', last_four: '4242' },
          });
        }
        if (url.endsWith('/checkout') && init?.method === 'POST') {
          checkoutAttempts += 1;
          const key = new Headers(init?.headers).get('Idempotency-Key');
          if (key) {
            sentKeys.push(key);
          }
          if (checkoutAttempts === 1) {
            throw new TypeError('Failed to fetch');
          }
          return jsonResponse(buildCheckoutResult(), 201);
        }
        if (url.endsWith('/products')) {
          return jsonResponse({ items: [TEST_PRODUCT], total: 1 });
        }
        return jsonResponse({}, 404);
      },
    );
    stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderCheckoutApp();

    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );
    const dialog = await screen.findByRole('dialog');

    await fillStep1Form(user, dialog);
    await user.click(
      within(dialog).getByRole('button', { name: /continuar al resumen/i }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: /confirmar y pagar/i }),
    );

    const retryButton = await within(dialog).findByRole('button', {
      name: 'Reintentar envío',
    });
    expect(retryButton).toBeInTheDocument();

    await user.click(retryButton);

    expect(
      await within(dialog).findByText('¡Gracias por tu pedido!'),
    ).toBeInTheDocument();
    expect(sentKeys).toHaveLength(2);
    expect(isValidUuidV4(sentKeys[0])).toBe(true);
    expect(sentKeys[1]).toBe(sentKeys[0]);
  });

  it('recovers from GET /checkout/acceptance failure via retry button and verifies SandboxCardHelper PCI isolation', async () => {
    let acceptanceCalls = 0;

    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/checkout/acceptance')) {
        acceptanceCalls += 1;
        if (acceptanceCalls === 1) {
          return jsonResponse(
            { code: 'GATEWAY_UNAVAILABLE', message: 'Servicio no disponible' },
            503,
          );
        }
        return jsonResponse(ACCEPTANCE_TOKENS);
      }
      return jsonResponse({ items: [TEST_PRODUCT], total: 1 });
    });
    stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    const { store } = renderCheckoutApp();

    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );
    const dialog = await screen.findByRole('dialog');

    const retryAcceptanceBtn = await within(dialog).findByRole('button', {
      name: /recargar términos/i,
    });
    await user.click(retryAcceptanceBtn);

    expect(
      await within(dialog).findByRole('checkbox', {
        name: /acepto los términos y condiciones del comercio/i,
      }),
    ).toBeInTheDocument();
    expect(acceptanceCalls).toBe(2);

    // The sandbox help precedes the customer fields and remains keyboard-accessible.
    const helper = within(dialog).getByRole('button', { name: /tarjetas de prueba \(sandbox\)/i });
    const nameField = within(dialog).getByLabelText(/nombre completo/i);
    expect(helper.compareDocumentPosition(nameField) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Exercise both SandboxCardHelper quick-fill buttons and assert PCI isolation
    await user.click(
      within(dialog).getByRole('button', {
        name: /tarjetas de prueba \(sandbox\)/i,
      }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: /aprobada •••• 4242/i }),
    );
    expect(within(dialog).getByLabelText(/número de tarjeta/i)).toHaveValue(
      '4242 4242 4242 4242',
    );
    expect(within(dialog).getByLabelText(/cvc/i)).toHaveValue('123');

    await user.click(
      within(dialog).getByRole('button', { name: /rechazada •••• 4111/i }),
    );
    expect(within(dialog).getByLabelText(/número de tarjeta/i)).toHaveValue(
      '4111 1111 1111 1111',
    );

    const reduxCheckoutJson = JSON.stringify(store.getState().checkout);
    const storageRaw = window.localStorage.getItem(CHECKOUT_STORAGE_KEY) ?? '';
    expect(reduxCheckoutJson).not.toContain('4242424242424242');
    expect(reduxCheckoutJson).not.toContain('4111111111111111');
    expect(reduxCheckoutJson).not.toContain('123');
    expect(storageRaw).not.toContain('4242424242424242');
    expect(storageRaw).not.toContain('4111111111111111');
    expect(storageRaw).not.toContain('123');
  });

  it('keeps CheckoutModal persistent on outside click and filters cascading Colombia departments and cities', async () => {
    const user = userEvent.setup();
    renderCheckoutApp();

    await user.click(
      screen.getByRole('button', { name: /pagar con tarjeta de crédito/i }),
    );
    const dialog = await screen.findByRole('dialog');

    // Clicking outside the modal (on the backdrop overlay) must NOT close it
    const overlay =
      document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]') ??
      document.body;
    overlay.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // City combobox is disabled until a department is chosen
    const cityTrigger = within(dialog).getByRole('combobox', { name: /ciudad/i });
    expect(cityTrigger).toBeDisabled();

    // Search department without accents ("antioquia") and select Antioquia
    const deptTrigger = within(dialog).getByRole('combobox', {
      name: /departamento/i,
    });
    await user.click(deptTrigger);
    await user.type(
      within(dialog).getByPlaceholderText(/buscar departamento/i),
      'antioquia',
    );
    await user.click(
      await within(dialog).findByRole('option', { name: 'Antioquia' }),
    );
    expect(deptTrigger).toHaveTextContent('Antioquia');
    expect(cityTrigger).toBeEnabled();

    // Search city without accents ("medellin") and select Medellín
    await user.click(cityTrigger);
    await user.type(
      within(dialog).getByPlaceholderText(/buscar ciudad/i),
      'medellin',
    );
    await user.click(
      await within(dialog).findByRole('option', { name: 'Medellín' }),
    );
    expect(cityTrigger).toHaveTextContent('Medellín');

    // Switching department clears incompatible city and updates city list
    await user.click(deptTrigger);
    await user.type(
      within(dialog).getByPlaceholderText(/buscar departamento/i),
      'valle',
    );
    await user.click(
      await within(dialog).findByRole('option', { name: 'Valle del Cauca' }),
    );
    expect(cityTrigger).toHaveTextContent(/selecciona ciudad/i);
    await user.click(cityTrigger);
    expect(
      await within(dialog).findByRole('option', { name: 'Cali' }),
    ).toBeInTheDocument();
  });
});
