import { Inject, Injectable } from '@nestjs/common';
import type { ProductListResponseDto } from '@raiz-viva/shared';
import { err, ok, type Result } from '../../domain/common/result';
import { DatabaseUnavailableError } from '../../domain/errors/domain.error';
import {
  PRODUCT_REPOSITORY_PORT,
  type ProductListFilter,
  type ProductRepositoryPort,
} from '../../domain/ports/product.repository.port';

@Injectable()
export class ListProductsUseCase {
  constructor(
    @Inject(PRODUCT_REPOSITORY_PORT)
    private readonly productRepo: ProductRepositoryPort,
  ) {}

  async execute(
    filter: ProductListFilter = {},
  ): Promise<Result<ProductListResponseDto, DatabaseUnavailableError>> {
    try {
      const items = await this.productRepo.findAll(filter);
      return ok({
        items,
        total: items.length,
      });
    } catch {
      return err(
        new DatabaseUnavailableError('Failed to retrieve product catalog'),
      );
    }
  }
}
