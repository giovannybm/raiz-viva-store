import { Inject, Injectable } from '@nestjs/common';
import type { ProductDto } from '@raiz-viva/shared';
import { err, ok, type Result } from '../../domain/common/result';
import {
  DatabaseUnavailableError,
  ProductNotFoundError,
} from '../../domain/errors/domain.error';
import {
  PRODUCT_REPOSITORY_PORT,
  type ProductRepositoryPort,
} from '../../domain/ports/product.repository.port';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class GetProductByIdUseCase {
  constructor(
    @Inject(PRODUCT_REPOSITORY_PORT)
    private readonly productRepo: ProductRepositoryPort,
  ) {}

  async execute(
    idOrSlug: string,
  ): Promise<Result<ProductDto, ProductNotFoundError | DatabaseUnavailableError>> {
    const normalized = idOrSlug.trim();
    if (!normalized) {
      return err(new ProductNotFoundError('Product not found', { idOrSlug }));
    }

    try {
      const product = UUID_REGEX.test(normalized)
        ? await this.productRepo.findById(normalized)
        : await this.productRepo.findBySlug(normalized);

      if (!product) {
        return err(
          new ProductNotFoundError('Product not found', {
            idOrSlug: normalized,
          }),
        );
      }

      return ok(product);
    } catch {
      return err(
        new DatabaseUnavailableError('Failed to retrieve product details'),
      );
    }
  }
}
