import { ApiPropertyOptional } from '@nestjs/swagger';
import { PRODUCT_CATEGORIES, type ProductCategory } from '@raiz-viva/shared';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { ProductSortOption } from '../../../domain/ports/product.repository.port';

export const PRODUCT_SORT_OPTIONS = [
  'featured',
  'price_asc',
  'price_desc',
] as const;

export class ListProductsQueryDto {
  @ApiPropertyOptional({
    description: 'Search keyword matching name, description, or active ingredients',
    maxLength: 100,
    example: 'ashwagandha',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    description: 'Filter by Raíz Viva product category',
    enum: PRODUCT_CATEGORIES,
    example: 'Adaptógenos',
  })
  @IsOptional()
  @IsIn(PRODUCT_CATEGORIES)
  category?: ProductCategory;

  @ApiPropertyOptional({
    description: 'Filter by product certification tag',
    maxLength: 60,
    example: 'Orgánico',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  certification?: string;

  @ApiPropertyOptional({
    description: 'Sort order for catalog results',
    enum: PRODUCT_SORT_OPTIONS,
    default: 'featured',
    example: 'price_asc',
  })
  @IsOptional()
  @IsIn(PRODUCT_SORT_OPTIONS)
  sort?: ProductSortOption;
}
