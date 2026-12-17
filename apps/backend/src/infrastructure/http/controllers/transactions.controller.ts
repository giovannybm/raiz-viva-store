import { Controller, Get, Header, Param } from '@nestjs/common';
import { ApiBadGatewayResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CheckoutResultDto } from '@raiz-viva/shared';
import { GetTransactionStatusUseCase } from '../../../application/checkout/get-transaction-status.use-case';
import { match } from '../../../domain/common/result';

@ApiTags('transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly getStatus: GetTransactionStatusUseCase) {}

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read a checkout and reconcile a pending payment' })
  @ApiOkResponse({ description: 'Persisted checkout with current payment and delivery status' })
  @ApiNotFoundResponse({ description: 'Transaction was not found' })
  @ApiBadGatewayResponse({ description: 'Gateway returned inconsistent transaction details' })
  async status(@Param('id') id: string): Promise<CheckoutResultDto> {
    return match(await this.getStatus.execute(id), {
      ok: (value) => value,
      err: (error) => { throw error; },
    });
  }
}
