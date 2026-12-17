import type { ProductCategory, ProductDto } from '@raiz-viva/shared';

export const PRODUCT_REPOSITORY_PORT = Symbol('PRODUCT_REPOSITORY_PORT');

export interface ProductRepositoryPort {
  findAll(category?: ProductCategory): Promise<ProductDto[]>;
  findById(id: string): Promise<ProductDto | null>;
  findBySlug(slug: string): Promise<ProductDto | null>;
}
