import type { ProductCategory, ProductDto } from '@raiz-viva/shared';

export const PRODUCT_REPOSITORY_PORT = Symbol('PRODUCT_REPOSITORY_PORT');

export type ProductSortOption = 'featured' | 'price_asc' | 'price_desc';

export interface ProductListFilter {
  q?: string;
  category?: ProductCategory;
  certification?: string;
  sort?: ProductSortOption;
}

export interface ProductRepositoryPort {
  findAll(filter?: ProductListFilter): Promise<ProductDto[]>;
  findById(id: string): Promise<ProductDto | null>;
  findBySlug(slug: string): Promise<ProductDto | null>;
  findManyByIds(ids: string[]): Promise<ProductDto[]>;
}
