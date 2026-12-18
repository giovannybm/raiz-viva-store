import { jest } from '@jest/globals';
import { stubGlobal, unstubAllGlobals, stubEnv, unstubAllEnvs } from '@/test/stubs';
import { fetchProductByIdOrSlug, fetchProducts } from './products.api';

describe('products.api', () => {
  beforeEach(() => {
    stubEnv('VITE_API_BASE_URL', '/api/v1');
  });

  afterEach(() => {
    unstubAllGlobals();
    unstubAllEnvs();
  });

  it('requests /products with no query string when params are empty or whitespace', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 }),
      ),
    );
    stubGlobal('fetch', fetchMock);

    await fetchProducts();
    await fetchProducts({ q: '   ' });

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/products', expect.any(Object));
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/products', expect.any(Object));
  });

  it('serializes trimmed q, category, certification, and sort query parameters', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 }),
    );
    stubGlobal('fetch', fetchMock);

    await fetchProducts({
      q: '  cúrcuma orgánica  ',
      category: 'Infusiones & Té',
      certification: 'Orgánico',
      sort: 'price_asc',
    });

    const [url] = fetchMock.mock.calls[0] as [string];
    const parsed = new URL(url, 'http://localhost');
    expect(parsed.pathname).toBe('/api/v1/products');
    expect(parsed.searchParams.get('q')).toBe('cúrcuma orgánica');
    expect(parsed.searchParams.get('category')).toBe('Infusiones & Té');
    expect(parsed.searchParams.get('certification')).toBe('Orgánico');
    expect(parsed.searchParams.get('sort')).toBe('price_asc');
  });

  it('URL-encodes idOrSlug in fetchProductByIdOrSlug', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ id: 'p-1', slug: 'te verde/matcha' }), { status: 200 }),
    );
    stubGlobal('fetch', fetchMock);

    await fetchProductByIdOrSlug('te verde/matcha');

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/products/te%20verde%2Fmatcha',
      expect.any(Object),
    );
  });
});
