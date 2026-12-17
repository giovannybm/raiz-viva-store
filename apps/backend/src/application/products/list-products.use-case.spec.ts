import type { ProductDto } from '@raiz-viva/shared';
import { DatabaseUnavailableError } from '../../domain/errors/domain.error';
import type {
  ProductListFilter,
  ProductRepositoryPort,
} from '../../domain/ports/product.repository.port';
import { ListProductsUseCase } from './list-products.use-case';

const SAMPLE_PRODUCTS: ProductDto[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'ashwagandha-ksm66',
    name: 'Ashwagandha KSM-66 Orgánica',
    description: 'Adaptógeno natural para el equilibrio diario.',
    category: 'Adaptógenos',
    certifications: ['Orgánico', 'Vegano'],
    activeIngredients: 'Extracto de raíz de Withania somnifera 600mg',
    dosage: '1 cápsula al día con alimentos',
    batchNumber: 'RV-2026-001',
    presentation: '60 cápsulas vegetales',
    imageUrl: '/images/products/ashwagandha-ksm66.svg',
    priceCents: 8_900_000,
    stock: 15,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    slug: 'magnesio-glicinato',
    name: 'Glicinato de Magnesio Puro',
    description: 'Mineral quelado de alta absorción.',
    category: 'Minerales',
    certifications: ['Sin Gluten', 'Vegano'],
    activeIngredients: 'Bisglicinato de magnesio 400mg',
    dosage: '2 cápsulas antes de dormir',
    batchNumber: 'RV-2026-002',
    presentation: '90 cápsulas vegetales',
    imageUrl: '/images/products/magnesio-glicinato.svg',
    priceCents: 7_500_000,
    stock: 8,
  },
];

function createFakeRepo(
  overrides: Partial<ProductRepositoryPort> = {},
): jest.Mocked<ProductRepositoryPort> {
  return {
    findAll: jest.fn(async () => SAMPLE_PRODUCTS),
    findById: jest.fn(async () => null),
    findBySlug: jest.fn(async () => null),
    ...overrides,
  } as jest.Mocked<ProductRepositoryPort>;
}

describe('ListProductsUseCase', () => {
  it('forwards filter to ProductRepositoryPort.findAll and returns ok({ items, total })', async () => {
    const repo = createFakeRepo();
    const useCase = new ListProductsUseCase(repo);
    const filter: ProductListFilter = {
      q: 'ashwagandha',
      category: 'Adaptógenos',
      certification: 'Orgánico',
      sort: 'price_asc',
    };

    const result = await useCase.execute(filter);

    expect(repo.findAll).toHaveBeenCalledTimes(1);
    expect(repo.findAll).toHaveBeenCalledWith(filter);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({
        items: SAMPLE_PRODUCTS,
        total: SAMPLE_PRODUCTS.length,
      });
    }
  });

  it('works with no filter argument and defaults to empty filter', async () => {
    const repo = createFakeRepo();
    const useCase = new ListProductsUseCase(repo);

    const result = await useCase.execute();

    expect(repo.findAll).toHaveBeenCalledWith({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.total).toBe(2);
    }
  });

  it('wraps unexpected repository failures in err(DatabaseUnavailableError)', async () => {
    const repo = createFakeRepo({
      findAll: jest.fn(async () => {
        throw new Error('connection refused');
      }),
    });
    const useCase = new ListProductsUseCase(repo);

    const result = await useCase.execute({ category: 'Adaptógenos' });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(DatabaseUnavailableError);
      expect(result.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(result.error.httpStatus).toBe(503);
    }
  });
});
