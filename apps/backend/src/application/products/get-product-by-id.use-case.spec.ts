import type { ProductDto } from '@raiz-viva/shared';
import {
  DatabaseUnavailableError,
  ProductNotFoundError,
} from '../../domain/errors/domain.error';
import type { ProductRepositoryPort } from '../../domain/ports/product.repository.port';
import { GetProductByIdUseCase } from './get-product-by-id.use-case';

const SAMPLE_PRODUCT: ProductDto = {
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
};

function createFakeRepo(
  overrides: Partial<ProductRepositoryPort> = {},
): jest.Mocked<ProductRepositoryPort> {
  return {
    findAll: jest.fn(async () => []),
    findById: jest.fn(async () => null),
    findBySlug: jest.fn(async () => null),
    ...overrides,
  } as jest.Mocked<ProductRepositoryPort>;
}

describe('GetProductByIdUseCase', () => {
  it('dispatches valid UUID strings to findById without calling findBySlug', async () => {
    const repo = createFakeRepo({
      findById: jest.fn(async () => SAMPLE_PRODUCT),
    });
    const useCase = new GetProductByIdUseCase(repo);

    const result = await useCase.execute(
      '  11111111-1111-4111-8111-111111111111  ',
    );

    expect(repo.findById).toHaveBeenCalledTimes(1);
    expect(repo.findById).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
    );
    expect(repo.findBySlug).not.toHaveBeenCalled();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(SAMPLE_PRODUCT);
    }
  });

  it('dispatches non-UUID slugs to findBySlug and never invokes findById', async () => {
    const repo = createFakeRepo({
      findBySlug: jest.fn(async () => SAMPLE_PRODUCT),
    });
    const useCase = new GetProductByIdUseCase(repo);

    const result = await useCase.execute('ashwagandha-ksm66');

    expect(repo.findBySlug).toHaveBeenCalledTimes(1);
    expect(repo.findBySlug).toHaveBeenCalledWith('ashwagandha-ksm66');
    expect(repo.findById).not.toHaveBeenCalled();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(SAMPLE_PRODUCT);
    }
  });

  it('returns err(ProductNotFoundError) when product does not exist', async () => {
    const repo = createFakeRepo();
    const useCase = new GetProductByIdUseCase(repo);

    const result = await useCase.execute('non-existent-slug');

    expect(repo.findBySlug).toHaveBeenCalledWith('non-existent-slug');
    expect(repo.findById).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(ProductNotFoundError);
      expect(result.error.code).toBe('PRODUCT_NOT_FOUND');
      expect(result.error.httpStatus).toBe(404);
    }
  });

  it('returns err(ProductNotFoundError) when idOrSlug is empty or whitespace', async () => {
    const repo = createFakeRepo();
    const useCase = new GetProductByIdUseCase(repo);

    const result = await useCase.execute('   ');

    expect(repo.findById).not.toHaveBeenCalled();
    expect(repo.findBySlug).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(ProductNotFoundError);
    }
  });

  it('wraps repository exceptions in err(DatabaseUnavailableError)', async () => {
    const repo = createFakeRepo({
      findBySlug: jest.fn(async () => {
        throw new Error('database timeout');
      }),
    });
    const useCase = new GetProductByIdUseCase(repo);

    const result = await useCase.execute('ashwagandha-ksm66');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(DatabaseUnavailableError);
      expect(result.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(result.error.httpStatus).toBe(503);
    }
  });
});
