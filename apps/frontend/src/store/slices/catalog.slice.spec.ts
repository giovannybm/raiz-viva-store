import { describe, expect, it } from 'vitest';
import type { ProductDto } from '@raiz-viva/shared';
import { formatCOP } from '@/lib/format-currency';
import {
  catalogReducer,
  fetchCatalog,
  resetFilters,
  selectAvailableCertifications,
  selectFilteredProducts,
  selectHasActiveFilters,
  selectProductByIdOrSlug,
  setCategoryFilter,
  setCertificationFilter,
  setSearchQuery,
  setSortOrder,
  type CatalogState,
} from './catalog.slice';

const MOCK_PRODUCTS: ProductDto[] = [
  {
    id: 'prod-1',
    slug: 'ashwagandha-ksm66',
    name: 'Ashwagandha KSM-66 Orgánica',
    description: 'Extracto estandarizado de raíz para manejo del estrés y balance diario.',
    category: 'Adaptógenos',
    certifications: ['Orgánico USDA', 'Vegano'],
    activeIngredients: 'Withania somnifera (raíz) 600mg',
    dosage: '1 cápsula al día con comida',
    batchNumber: 'Lote RV-2026-01',
    presentation: '60 cápsulas vegetales',
    imageUrl: '/images/products/ashwagandha-ksm66.svg',
    priceCents: 8_900_000,
    stock: 12,
  },
  {
    id: 'prod-2',
    slug: 'te-matcha-ceremonial',
    name: 'Té Matcha Ceremonial Uji',
    description: 'Polvo fino de hojas jóvenes ricas en antioxidantes y L-teanina.',
    category: 'Infusiones & Té',
    certifications: ['Orgánico USDA', 'Sin Gluten'],
    activeIngredients: 'Camellia sinensis molido a la piedra',
    dosage: '1 cucharadita en agua a 80°C',
    batchNumber: 'Lote RV-2026-02',
    presentation: 'Lata 50g',
    imageUrl: '/images/products/te-matcha-ceremonial.svg',
    priceCents: 6_400_000,
    stock: 8,
  },
  {
    id: 'prod-3',
    slug: 'magnesio-bisglicinato',
    name: 'Magnesio Bisglicinato Puro',
    description: 'Mineral quelado de alta biodisponibilidad para descanso profundo.',
    category: 'Minerales',
    certifications: ['Vegano', 'Sin Gluten'],
    activeIngredients: 'Bisglicinato de magnesio elemental 300mg',
    dosage: '2 cápsulas antes de dormir',
    batchNumber: 'Lote RV-2026-03',
    presentation: '90 cápsulas',
    imageUrl: '/images/products/magnesio-bisglicinato.svg',
    priceCents: 11_500_000,
    stock: 3,
  },
];

function createState(overrides?: Partial<CatalogState>): { catalog: CatalogState } {
  const base = catalogReducer(undefined, { type: '@@INIT' });
  return {
    catalog: {
      ...base,
      items: MOCK_PRODUCTS,
      status: 'succeeded',
      ...overrides,
    },
  };
}

describe('formatCOP', () => {
  it('formats COP integer cents deterministically without NBSP mismatch', () => {
    expect(formatCOP(8_900_000)).toBe('$89.000 COP');
    expect(formatCOP(300_000)).toBe('$3.000 COP');
    expect(formatCOP(15_000_000)).toBe('$150.000 COP');
    expect(formatCOP(0)).toBe('$0 COP');
  });
});

describe('catalogSlice', () => {
  it('hydrates products on fetchCatalog.fulfilled', () => {
    const initial = catalogReducer(undefined, { type: '@@INIT' });
    const loading = catalogReducer(initial, fetchCatalog.pending('req-1', undefined));
    expect(loading.status).toBe('loading');

    const loaded = catalogReducer(
      loading,
      fetchCatalog.fulfilled(MOCK_PRODUCTS, 'req-1', undefined),
    );
    expect(loaded.status).toBe('succeeded');
    expect(loaded.items).toHaveLength(3);
    expect(loaded.error).toBeNull();
  });

  it('filters by case-insensitive keyword q across name, description, and activeIngredients', () => {
    const byName = createState({
      filters: { q: 'MATCHA', category: null, certification: null, sort: 'featured' },
    });
    expect(selectFilteredProducts(byName).map((p) => p.slug)).toEqual(['te-matcha-ceremonial']);

    const byDescription = createState({
      filters: { q: 'descanso profundo', category: null, certification: null, sort: 'featured' },
    });
    expect(selectFilteredProducts(byDescription).map((p) => p.slug)).toEqual([
      'magnesio-bisglicinato',
    ]);

    const byIngredient = createState({
      filters: { q: 'withania somnifera', category: null, certification: null, sort: 'featured' },
    });
    expect(selectFilteredProducts(byIngredient).map((p) => p.slug)).toEqual(['ashwagandha-ksm66']);
  });

  it('filters by exact category and certification', () => {
    let state = createState().catalog;
    state = catalogReducer(state, setCategoryFilter('Adaptógenos'));
    expect(selectFilteredProducts({ catalog: state }).map((p) => p.slug)).toEqual([
      'ashwagandha-ksm66',
    ]);

    state = catalogReducer(state, setCategoryFilter(null));
    state = catalogReducer(state, setCertificationFilter('Sin Gluten'));
    expect(selectFilteredProducts({ catalog: state }).map((p) => p.slug)).toEqual([
      'te-matcha-ceremonial',
      'magnesio-bisglicinato',
    ]);
  });

  it('sorts deterministically by featured, price_asc, and price_desc without mutating items', () => {
    const base = createState().catalog;
    const originalOrder = base.items.map((p) => p.slug);

    const ascState = catalogReducer(base, setSortOrder('price_asc'));
    expect(selectFilteredProducts({ catalog: ascState }).map((p) => p.slug)).toEqual([
      'te-matcha-ceremonial',
      'ashwagandha-ksm66',
      'magnesio-bisglicinato',
    ]);

    const descState = catalogReducer(ascState, setSortOrder('price_desc'));
    expect(selectFilteredProducts({ catalog: descState }).map((p) => p.slug)).toEqual([
      'magnesio-bisglicinato',
      'ashwagandha-ksm66',
      'te-matcha-ceremonial',
    ]);

    const featuredState = catalogReducer(descState, setSortOrder('featured'));
    expect(selectFilteredProducts({ catalog: featuredState }).map((p) => p.slug)).toEqual(
      originalOrder,
    );
    expect(base.items.map((p) => p.slug)).toEqual(originalOrder);
  });

  it('resets q, category, certification, and sort via resetFilters', () => {
    let state = createState().catalog;
    state = catalogReducer(state, setSearchQuery('ashwagandha'));
    state = catalogReducer(state, setCategoryFilter('Adaptógenos'));
    state = catalogReducer(state, setCertificationFilter('Vegano'));
    state = catalogReducer(state, setSortOrder('price_desc'));

    expect(selectHasActiveFilters({ catalog: state })).toBe(true);

    const reset = catalogReducer(state, resetFilters());
    expect(reset.filters).toEqual({
      q: '',
      category: null,
      certification: null,
      sort: 'featured',
    });
    expect(selectHasActiveFilters({ catalog: reset })).toBe(false);
    expect(selectFilteredProducts({ catalog: reset })).toHaveLength(3);
  });

  it('derives sorted unique certifications and resolves products by id or slug', () => {
    const state = createState();
    expect(selectAvailableCertifications(state)).toEqual([
      'Orgánico USDA',
      'Sin Gluten',
      'Vegano',
    ]);
    expect(selectProductByIdOrSlug(state, 'prod-2')?.slug).toBe('te-matcha-ceremonial');
    expect(selectProductByIdOrSlug(state, 'magnesio-bisglicinato')?.id).toBe('prod-3');
    expect(selectProductByIdOrSlug(state, 'inexistente')).toBeUndefined();
  });
});
