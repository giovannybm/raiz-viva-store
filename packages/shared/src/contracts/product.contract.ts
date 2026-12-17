import type { ProductCategory } from '../enums/product-category.enum.js';

export interface ProductDto {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: ProductCategory;
  certifications: string[];
  activeIngredients: string;
  dosage: string;
  batchNumber: string;
  presentation: string;
  imageUrl: string;
  priceCents: number;
  stock: number;
}

export interface ProductListResponseDto {
  items: ProductDto[];
  total: number;
}
