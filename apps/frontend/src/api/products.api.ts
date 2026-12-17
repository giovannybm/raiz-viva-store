import type {
  ProductCategory,
  ProductDto,
  ProductListResponseDto,
} from '@raiz-viva/shared';
import { fetchJson } from '@/lib/api-client';

export type CatalogSortOrder = 'featured' | 'price_asc' | 'price_desc';

export interface FetchProductsParams {
  q?: string;
  category?: ProductCategory;
  certification?: string;
  sort?: CatalogSortOrder;
}

export async function fetchProducts(
  params?: FetchProductsParams,
): Promise<ProductListResponseDto> {
  const searchParams = new URLSearchParams();

  if (params?.q && params.q.trim().length > 0) {
    searchParams.set('q', params.q.trim());
  }
  if (params?.category) {
    searchParams.set('category', params.category);
  }
  if (params?.certification) {
    searchParams.set('certification', params.certification);
  }
  if (params?.sort) {
    searchParams.set('sort', params.sort);
  }

  const queryString = searchParams.toString();
  const path = queryString.length > 0 ? `/products?${queryString}` : '/products';
  return fetchJson<ProductListResponseDto>(path);
}

export async function fetchProductByIdOrSlug(idOrSlug: string): Promise<ProductDto> {
  return fetchJson<ProductDto>(`/products/${encodeURIComponent(idOrSlug)}`);
}
