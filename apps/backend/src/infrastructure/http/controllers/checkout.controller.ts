import { Controller, Get, Header } from '@nestjs/common';
import { ApiBadGatewayResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AcceptanceTokensDto } from '@raiz-viva/shared';
import { GetPaymentAcceptanceUseCase } from '../../../application/checkout/get-payment-acceptance.use-case';
import { match } from '../../../domain/common/result';

@ApiTags('checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly getPaymentAcceptance: GetPaymentAcceptanceUseCase) {}

  @Get('acceptance')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get payment terms and personal data authorization' })
  @ApiOkResponse({
    description: 'Payment acceptance tokens and legal document links',
    schema: {
      type: 'object',
      required: ['acceptanceToken', 'acceptancePermalink', 'personalDataAuthToken', 'personalDataAuthPermalink'],
      properties: {
        acceptanceToken: { type: 'string' },
        acceptancePermalink: { type: 'string', format: 'uri' },
        personalDataAuthToken: { type: 'string' },
        personalDataAuthPermalink: { type: 'string', format: 'uri' },
      },
    },
  })
  @ApiBadGatewayResponse({ description: 'Payment gateway is unavailable (PAYMENT_GATEWAY_UNAVAILABLE)' })
  async acceptance(): Promise<AcceptanceTokensDto> {
    return match(await this.getPaymentAcceptance.execute(), {
      ok: (value) => value,
      err: (error) => { throw error; },
    });
  }
}
