import type { ProductCategory, ProductDto } from '@raiz-viva/shared';
import type { Product } from '../../../generated/prisma/client';

export function mapPrismaProductToDto(record: Product): ProductDto {
  return {
    id: record.id,
    slug: record.slug,
    name: record.name,
    description: record.description,
    category: record.category as ProductCategory,
    certifications: record.certifications,
    activeIngredients: record.activeIngredients,
    dosage: record.dosage,
    batchNumber: record.batchNumber,
    presentation: record.presentation,
    imageUrl: record.imageUrl,
    priceCents: record.priceCents,
    stock: record.stock,
  };
}
