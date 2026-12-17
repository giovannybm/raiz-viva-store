import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { ProductDto, ProductListResponseDto } from '@raiz-viva/shared';
import { GetProductByIdUseCase } from '../../../application/products/get-product-by-id.use-case';
import { ListProductsUseCase } from '../../../application/products/list-products.use-case';
import { match } from '../../../domain/common/result';
import { ListProductsQueryDto } from '../dto/list-products-query.dto';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly listProductsUseCase: ListProductsUseCase,
    private readonly getProductByIdUseCase: GetProductByIdUseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List natural products with optional search, filters, and sorting',
  })
  @ApiOkResponse({
    description: 'Catalog product list returned successfully',
  })
  @ApiBadRequestResponse({
    description: 'Invalid query parameters (VALIDATION_ERROR)',
  })
  async list(
    @Query() query: ListProductsQueryDto,
  ): Promise<ProductListResponseDto> {
    const result = await this.listProductsUseCase.execute(query);
    return match(result, {
      ok: (value) => value,
      err: (error) => {
        throw error;
      },
    });
  }

  @Get(':idOrSlug')
  @ApiOperation({
    summary: 'Get a single natural product by UUID v4 ID or clean slug',
  })
  @ApiParam({
    name: 'idOrSlug',
    description: 'Product UUID v4 identifier or URL slug',
    example: 'ashwagandha-ksm66',
  })
  @ApiOkResponse({
    description: 'Product details returned successfully',
  })
  @ApiNotFoundResponse({
    description: 'Product not found (PRODUCT_NOT_FOUND)',
  })
  async getByIdOrSlug(@Param('idOrSlug') idOrSlug: string): Promise<ProductDto> {
    const result = await this.getProductByIdUseCase.execute(idOrSlug);
    return match(result, {
      ok: (value) => value,
      err: (error) => {
        throw error;
      },
    });
  }
}
