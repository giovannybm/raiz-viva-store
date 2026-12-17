import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBadGatewayResponse, ApiBadRequestResponse, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AcceptanceTokensDto, CheckoutResultDto } from '@raiz-viva/shared';
import { GetPaymentAcceptanceUseCase } from '../../../application/checkout/get-payment-acceptance.use-case';
import { ProcessCheckoutUseCase } from '../../../application/checkout/process-checkout.use-case';
import { match } from '../../../domain/common/result';
import { CreateCheckoutDto } from '../dto/create-checkout.dto';

@ApiTags('checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(
    private readonly getPaymentAcceptance: GetPaymentAcceptanceUseCase,
    private readonly processCheckout: ProcessCheckoutUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Place a checkout with server-calculated totals and a tokenized card' })
  @ApiCreatedResponse({ description: 'Persisted checkout with the latest payment and delivery status' })
  @ApiBadRequestResponse({ description: 'Invalid checkout payload' })
  @ApiNotFoundResponse({ description: 'A product was not found' })
  @ApiConflictResponse({ description: 'Insufficient stock' })
  @ApiBadGatewayResponse({ description: 'Payment gateway unavailable or returned inconsistent transaction details' })
  async checkout(@Body() dto: CreateCheckoutDto): Promise<CheckoutResultDto> {
    return match(await this.processCheckout.execute(dto), {
      ok: (value) => value,
      err: (error) => { throw error; },
    });
  }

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
