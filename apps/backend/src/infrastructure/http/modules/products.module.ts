import { Module } from '@nestjs/common';
import { GetProductByIdUseCase } from '../../../application/products/get-product-by-id.use-case';
import { ListProductsUseCase } from '../../../application/products/list-products.use-case';
import { PRODUCT_REPOSITORY_PORT } from '../../../domain/ports/product.repository.port';
import { PrismaProductRepository } from '../../persistence/repositories/prisma-product.repository';
import { ProductsController } from '../controllers/products.controller';

@Module({
  controllers: [ProductsController],
  providers: [
    ListProductsUseCase,
    GetProductByIdUseCase,
    {
      provide: PRODUCT_REPOSITORY_PORT,
      useClass: PrismaProductRepository,
    },
  ],
})
export class ProductsModule {}
