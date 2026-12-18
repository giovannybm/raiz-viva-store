import { jest } from '@jest/globals';
import { stubGlobal, unstubAllGlobals, stubEnv, unstubAllEnvs } from '@/test/stubs';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import {
  BASE_FEE_CENTS,
  SHIPPING_FEE_CENTS,
  type ProductDto,
} from '@raiz-viva/shared';
import { App } from '@/App';
import { formatCOP } from '@/lib/format-currency';
import { createAppStore } from '@/store';
import type { CartIntentItem } from '@/store/cart-persistence';
import { fetchCatalog } from '@/store/slices/catalog.slice';

const PRODUCT_IN_STOCK: ProductDto = {
  id: 'prod-in-stock',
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

const PRODUCT_LOW_STOCK: ProductDto = {
  id: 'prod-low-stock',
  slug: 'te-matcha-ceremonial',
  name: 'Té Matcha Ceremonial Uji',
  description: 'Polvo fino de hojas jóvenes cultivadas a la sombra.',
  category: 'Infusiones & Té',
  certifications: ['Orgánico USDA'],
  activeIngredients: 'Camellia sinensis grado ceremonial 100%',
  dosage: 'Batir 1 cucharadita en 150 ml de agua a 75 °C.',
  batchNumber: 'RV-2026-02',
  presentation: 'Lata 50g',
  imageUrl: '/images/products/te-matcha-ceremonial.svg',
  priceCents: 6_400_000, // $64.000 COP
  stock: 2,
};

const PRODUCT_OUT_OF_STOCK: ProductDto = {
  id: 'prod-out-of-stock',
  slug: 'magnesio-bisglicinato',
  name: 'Magnesio Bisglicinato Puro',
  description: 'Mineral quelado de alta absorción para descanso nocturno.',
  category: 'Minerales',
  certifications: ['Sin Gluten'],
  activeIngredients: 'Bisglicinato de magnesio elemental 300 mg',
  dosage: 'Tomar 2 cápsulas antes de dormir.',
  batchNumber: 'RV-2026-03',
  presentation: '90 cápsulas',
  imageUrl: '/images/products/magnesio-bisglicinato.svg',
  priceCents: 7_200_000, // $72.000 COP
  stock: 0,
};

const PRODUCT_RELATED_ADAPTOGEN: ProductDto = {
  id: 'prod-related-adaptogen',
  slug: 'reishi-extracto-dual',
  name: 'Reishi Extracto Dual Orgánico',
  description: 'Hongo adaptógeno para inmunidad y serenidad.',
  category: 'Adaptógenos',
  certifications: ['Orgánico USDA', 'Vegano'],
  activeIngredients: 'Extracto dual de Ganoderma lucidum 500 mg',
  dosage: 'Tomar 1 cápsula en la tarde.',
  batchNumber: 'RV-2026-04',
  presentation: 'Frasco de vidrio ámbar x 60 cápsulas vegetales (500 mg)',
  imageUrl: '/images/products/reishi-extracto-dual.svg',
  priceCents: 9_500_000, // $95.000 COP
  stock: 12,
};

const FIXTURE_PRODUCTS: ProductDto[] = [
  PRODUCT_IN_STOCK,
  PRODUCT_LOW_STOCK,
  PRODUCT_OUT_OF_STOCK,
  PRODUCT_RELATED_ADAPTOGEN,
];

function renderAppAt(
  initialEntry: string,
  preloadedCart: CartIntentItem[] = [],
) {
  const store = createAppStore(preloadedCart);
  store.dispatch(fetchCatalog.fulfilled(FIXTURE_PRODUCTS, 'test-req', undefined));

  const view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <App />
      </MemoryRouter>
    </Provider>,
  );

  return { store, ...view };
}

describe('CatalogPage, ProductDetailPage & CartPage behavioral flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    stubEnv('VITE_API_BASE_URL', '/api/v1');
  });

  afterEach(() => {
    unstubAllGlobals();
    unstubAllEnvs();
  });

  it('renders COP prices, stock badges, disables out-of-stock CTA, and filters/resets catalog', async () => {
    const user = userEvent.setup();
    renderAppAt('/');

    expect(screen.getByRole('heading', { level: 1, name: 'Botánica funcional para tu bienestar diario' })).toBeInTheDocument();
    expect(screen.getByText(formatCOP(PRODUCT_IN_STOCK.priceCents))).toBeInTheDocument();
    expect(screen.getByText(formatCOP(PRODUCT_LOW_STOCK.priceCents))).toBeInTheDocument();
    expect(screen.getByText(formatCOP(PRODUCT_OUT_OF_STOCK.priceCents))).toBeInTheDocument();

    expect(screen.getAllByText('En stock').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Últimas 2 unidades')).toBeInTheDocument();
    expect(screen.getAllByText('Agotado').length).toBeGreaterThanOrEqual(1);

    const outOfStockHeading = screen.getByRole('link', {
      name: PRODUCT_OUT_OF_STOCK.name,
    });
    const outOfStockCard = outOfStockHeading.closest('article') ?? outOfStockHeading.closest('[data-slot="card"]');
    expect(outOfStockCard).not.toBeNull();
    const outOfStockButton = within(outOfStockCard as HTMLElement).getByRole('button', {
      name: /agotado|agregar al carrito/i,
    });
    expect(outOfStockButton).toBeDisabled();

    // Filter by keyword
    const searchInput = screen.getByLabelText('Buscar productos');
    await user.type(searchInput, 'Matcha');

    expect(screen.getByText(PRODUCT_LOW_STOCK.name)).toBeInTheDocument();
    expect(screen.queryByText(PRODUCT_IN_STOCK.name)).not.toBeInTheDocument();

    // Filter to empty state and reset
    await user.clear(searchInput);
    await user.type(searchInput, 'inexistente-xyz');
    expect(screen.getByText('No encontramos productos')).toBeInTheDocument();

    const clearButtons = screen.getAllByRole('button', {
      name: /limpiar filtros/i,
    });
    await user.click(clearButtons[0]);

    expect(screen.getByText(PRODUCT_IN_STOCK.name)).toBeInTheDocument();
    expect(screen.getByText(PRODUCT_LOW_STOCK.name)).toBeInTheDocument();
    expect(screen.getByText(PRODUCT_OUT_OF_STOCK.name)).toBeInTheDocument();

    const categories = screen.getByRole('group', { name: 'Filtrar por categoría' });
    await user.click(within(categories).getByRole('button', { name: 'Adaptógenos' }));

    expect(screen.getByText(PRODUCT_IN_STOCK.name)).toBeInTheDocument();
    expect(screen.queryByText(PRODUCT_LOW_STOCK.name)).not.toBeInTheDocument();
  });

  it('combines certification pills with category and clears the active filters', async () => {
    const user = userEvent.setup();
    renderAppAt('/');
    await user.click(screen.getByText('Certificaciones', { selector: 'summary' }));
    const certifications = screen.getByRole('group', { name: 'Filtrar por certificación' });
    const vegan = within(certifications).getByRole('button', { name: 'Vegano' });

    await user.click(vegan);
    expect(vegan).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(PRODUCT_IN_STOCK.name)).toBeInTheDocument();
    expect(screen.queryByText(PRODUCT_LOW_STOCK.name)).not.toBeInTheDocument();

    const categories = screen.getByRole('group', { name: 'Filtrar por categoría' });
    await user.click(within(categories).getByRole('button', { name: PRODUCT_LOW_STOCK.category }));
    expect(screen.getByText('No encontramos productos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(vegan).toHaveAttribute('aria-pressed', 'false');
    expect(within(categories).getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(PRODUCT_LOW_STOCK.name)).toBeInTheDocument();
  });

  it('renders product detail botanical metadata and caps quantity stepper at live stock', async () => {
    const user = userEvent.setup();
    renderAppAt(`/products/${PRODUCT_LOW_STOCK.slug}`);

    expect(
      screen.getByRole('heading', { level: 1, name: PRODUCT_LOW_STOCK.name }),
    ).toBeInTheDocument();
    expect(screen.getByText(PRODUCT_LOW_STOCK.activeIngredients)).toBeInTheDocument();

    // Open accordion panels for dosage and batch number
    await user.click(screen.getByRole('button', { name: /dosis sugerida/i }));
    expect(screen.getByText(PRODUCT_LOW_STOCK.dosage)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /lote y trazabilidad/i }),
    );
    expect(
      screen.getAllByText(new RegExp(PRODUCT_LOW_STOCK.batchNumber)).length,
    ).toBeGreaterThanOrEqual(1);

    // Quantity stepper starts at 1 and caps at stock = 2
    const incrementButton = screen.getByRole('button', {
      name: /aumentar cantidad/i,
    });
    expect(incrementButton).toBeEnabled();

    await user.click(incrementButton);
    expect(incrementButton).toBeDisabled();
    expect(
      screen.getByText(/Máximo disponible en inventario \(2 uds\.\)/i),
    ).toBeInTheDocument();
  });

  it('disables checkout CTA when cart is empty and displays empty state', () => {
    renderAppAt('/cart');

    expect(screen.getByText('Tu carrito está vacío')).toBeInTheDocument();
    const checkoutButton = screen.getByRole('button', {
      name: /pagar con tarjeta de crédito/i,
    });
    expect(checkoutButton).toBeDisabled();
  });

  it('displays exact COP breakdown on /cart and opens Phase 4 CheckoutModal at Step 1', async () => {
    stubGlobal(
      'fetch',
      jest.fn(async () =>
        new Response(
          JSON.stringify({
            acceptanceToken: 'acc_tok_test',
            acceptancePermalink: 'https://example.com/terms',
            personalDataAuthToken: 'pers_tok_test',
            personalDataAuthPermalink: 'https://example.com/privacy',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const user = userEvent.setup();
    renderAppAt('/cart', [
      { productId: PRODUCT_IN_STOCK.id, quantity: 1 },
    ]);

    const summary = screen.getByRole('complementary', {
      name: 'Resumen del pedido',
    });

    const expectedSubtotal = PRODUCT_IN_STOCK.priceCents; // $89.000 COP
    const expectedTotal = expectedSubtotal + BASE_FEE_CENTS + SHIPPING_FEE_CENTS; // $104.000 COP

    expect(within(summary).getByText('Subtotal')).toBeInTheDocument();
    expect(within(summary).getByText(formatCOP(expectedSubtotal))).toBeInTheDocument();
    expect(within(summary).getByText('Tarifa base')).toBeInTheDocument();
    expect(within(summary).getByText(formatCOP(BASE_FEE_CENTS))).toBeInTheDocument();
    expect(within(summary).getByText('Envío ecológico')).toBeInTheDocument();
    expect(within(summary).getByText(formatCOP(SHIPPING_FEE_CENTS))).toBeInTheDocument();
    expect(within(summary).getByText(formatCOP(expectedTotal))).toBeInTheDocument();

    const checkoutButton = within(summary).getByRole('button', {
      name: /pagar con tarjeta de crédito/i,
    });
    expect(checkoutButton).toBeEnabled();

    await user.click(checkoutButton);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Datos del cliente y envío' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('heading', { name: 'Pago con tarjeta de crédito' }),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: /volver al carrito/i }),
    );
    expect(
      screen.queryByRole('heading', { name: 'Datos del cliente y envío' }),
    ).not.toBeInTheDocument();
  });

  it('shows free shipping banner reached and Gratis shipping when subtotal >= $150.000 COP', () => {
    renderAppAt('/cart', [
      { productId: PRODUCT_IN_STOCK.id, quantity: 2 }, // $178.000 COP
    ]);

    expect(
      screen.getByText('¡Tienes envío ecológico gratis en este pedido!'),
    ).toBeInTheDocument();

    const summary = screen.getByRole('complementary', {
      name: 'Resumen del pedido',
    });
    expect(within(summary).getByText('Gratis')).toBeInTheDocument();
  });

  it('opens Quick View drawer from catalog card and adds product to cart', async () => {
    const user = userEvent.setup();
    const { store } = renderAppAt('/');

    const quickViewButtons = screen.getAllByRole('button', {
      name: /vista rápida/i,
    });
    expect(quickViewButtons.length).toBe(FIXTURE_PRODUCTS.length);

    await user.click(quickViewButtons[0]);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(PRODUCT_IN_STOCK.name)).toBeInTheDocument();
    expect(
      within(dialog).getByText(PRODUCT_IN_STOCK.activeIngredients),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', {
        name: /ver ficha completa del producto/i,
      }),
    ).toHaveAttribute('href', `/products/${PRODUCT_IN_STOCK.slug}`);

    await user.keyboard('{Escape}');
    expect(quickViewButtons[0]).toHaveFocus();
    await user.click(quickViewButtons[0]);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /agregar al carrito/i }),
    );

    expect(store.getState().cart.items).toEqual([
      { productId: PRODUCT_IN_STOCK.id, quantity: 1 },
    ]);
  });

  it('renders Related Products by category on ProductDetailPage and filters catalog when clicking breadcrumb category', async () => {
    const user = userEvent.setup();
    renderAppAt(`/products/${PRODUCT_IN_STOCK.slug}`);

    const relatedHeading = screen.getByRole('heading', {
      level: 2,
      name: 'Productos relacionados',
    });
    const relatedSection = relatedHeading.closest('section');
    expect(relatedSection).not.toBeNull();
    expect(
      within(relatedSection as HTMLElement).getByText(
        PRODUCT_RELATED_ADAPTOGEN.name,
      ),
    ).toBeInTheDocument();
    expect(
      within(relatedSection as HTMLElement).queryByText(PRODUCT_IN_STOCK.name),
    ).not.toBeInTheDocument();

    const breadcrumb = screen.getByRole('navigation', {
      name: 'Ruta de navegación',
    });
    await user.click(
      within(breadcrumb).getByRole('button', { name: PRODUCT_IN_STOCK.category }),
    );

    // Navigated to catalog filtered by Adaptógenos
    expect(screen.getByRole('heading', { level: 1, name: 'Botánica funcional para tu bienestar diario' })).toBeInTheDocument();
    expect(screen.getByText(PRODUCT_IN_STOCK.name)).toBeInTheDocument();
    expect(screen.getByText(PRODUCT_RELATED_ADAPTOGEN.name)).toBeInTheDocument();
    expect(screen.queryByText(PRODUCT_LOW_STOCK.name)).not.toBeInTheDocument();
  });

  it('renders loading skeletons while GET /products is pending and recovers from fetch error via Reintentar', async () => {
    let resolveFirst!: (res: Response) => void;
    let callCount = 0;

    const fetchMock = jest.fn(() => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ items: FIXTURE_PRODUCTS, total: FIXTURE_PRODUCTS.length }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });
    stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    const store = createAppStore([]);
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </Provider>,
    );

    expect(
      screen.getByLabelText('Cargando catálogo de productos'),
    ).toBeInTheDocument();

    // Fail the first request -> error banner with Reintentar CTA
    resolveFirst(
      new Response(
        JSON.stringify({ code: 'INTERNAL_ERROR', message: 'Error de red' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    expect(
      await screen.findByText('No pudimos cargar el catálogo'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(
      await screen.findByText(PRODUCT_IN_STOCK.name),
    ).toBeInTheDocument();
    expect(callCount).toBe(2);
  });

  it('renders Producto no encontrado for /products/does-not-exist and supports stepper increment/decrement + add to cart', async () => {
    const fetchMock = jest.fn(async () =>
      new Response(
        JSON.stringify({ code: 'PRODUCT_NOT_FOUND', message: 'Not found' }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    stubGlobal('fetch', fetchMock);

    const { unmount } = renderAppAt('/products/does-not-exist');

    expect(
      await screen.findByRole('heading', { name: 'Producto no encontrado' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /volver al catálogo/i }),
    ).toHaveAttribute('href', '/');

    unmount();

    const user = userEvent.setup();
    const { store } = renderAppAt(`/products/${PRODUCT_IN_STOCK.slug}`);

    const incBtn = screen.getByRole('button', { name: /aumentar cantidad/i });
    const decBtn = screen.getByRole('button', { name: /disminuir cantidad/i });

    expect(decBtn).toBeDisabled();
    await user.click(incBtn);
    await user.click(incBtn);
    expect(decBtn).toBeEnabled();
    await user.click(decBtn);

    await user.click(
      screen.getAllByRole('button', { name: /agregar al carrito/i })[0],
    );
    expect(store.getState().cart.items).toEqual([
      { productId: PRODUCT_IN_STOCK.id, quantity: 2 },
    ]);
  });

  it('supports CartItemRow increment, decrement, and remove actions on /cart', async () => {
    const user = userEvent.setup();
    const { store } = renderAppAt('/cart', [
      { productId: PRODUCT_IN_STOCK.id, quantity: 1 },
    ]);

    const incBtn = screen.getByRole('button', {
      name: new RegExp(`aumentar cantidad de ${PRODUCT_IN_STOCK.name}`, 'i'),
    });
    const decBtn = screen.getByRole('button', {
      name: new RegExp(`disminuir cantidad de ${PRODUCT_IN_STOCK.name}`, 'i'),
    });

    await user.click(incBtn);
    expect(store.getState().cart.items).toEqual([
      { productId: PRODUCT_IN_STOCK.id, quantity: 2 },
    ]);

    await user.click(decBtn);
    expect(store.getState().cart.items).toEqual([
      { productId: PRODUCT_IN_STOCK.id, quantity: 1 },
    ]);

    const removeBtn = screen.getByRole('button', {
      name: new RegExp(`eliminar ${PRODUCT_IN_STOCK.name}`, 'i'),
    });
    await user.click(removeBtn);
    expect(store.getState().cart.items).toEqual([]);
    expect(screen.getByText('Tu carrito está vacío')).toBeInTheDocument();
  });
});
