import { Injectable } from '@nestjs/common';
import type { ProductDto } from '@raiz-viva/shared';
import type { Prisma } from '../../../generated/prisma/client';
import type {
  ProductListFilter,
  ProductRepositoryPort,
} from '../../../domain/ports/product.repository.port';
import { PrismaService } from '../prisma.service';
import { mapPrismaProductToDto } from '../mappers/product.mapper';

@Injectable()
export class PrismaProductRepository implements ProductRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(filter: ProductListFilter = {}): Promise<ProductDto[]> {
    const where: Prisma.ProductWhereInput = {};

    if (filter.category) {
      where.category = filter.category;
    }

    if (filter.certification) {
      where.certifications = { has: filter.certification };
    }

    const searchTerm = filter.q?.trim();
    if (searchTerm) {
      where.OR = [
        { name: { contains: searchTerm, mode: 'insensitive' } },
        { description: { contains: searchTerm, mode: 'insensitive' } },
        { activeIngredients: { contains: searchTerm, mode: 'insensitive' } },
      ];
    }

    let orderBy: Prisma.ProductOrderByWithRelationInput;
    switch (filter.sort) {
      case 'price_asc':
        orderBy = { priceCents: 'asc' };
        break;
      case 'price_desc':
        orderBy = { priceCents: 'desc' };
        break;
      case 'featured':
      default:
        orderBy = { batchNumber: 'asc' };
        break;
    }

    const records = await this.prisma.product.findMany({
      where,
      orderBy,
    });

    return records.map(mapPrismaProductToDto);
  }

  async findById(id: string): Promise<ProductDto | null> {
    const record = await this.prisma.product.findUnique({
      where: { id },
    });
    return record ? mapPrismaProductToDto(record) : null;
  }

  async findBySlug(slug: string): Promise<ProductDto | null> {
    const record = await this.prisma.product.findUnique({
      where: { slug },
    });
    return record ? mapPrismaProductToDto(record) : null;
  }

  async findManyByIds(ids: string[]): Promise<ProductDto[]> {
    if (ids.length === 0) {
      return [];
    }
    const records = await this.prisma.product.findMany({
      where: { id: { in: ids } },
    });
    return records.map(mapPrismaProductToDto);
  }
}
