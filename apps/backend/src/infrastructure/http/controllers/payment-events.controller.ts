import { Body, Controller, Headers, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { HandlePaymentWebhookUseCase } from '../../../application/checkout/handle-payment-webhook.use-case';
import { match } from '../../../domain/common/result';

@ApiTags('payments')
@Controller('payments')
export class PaymentEventsController {
  constructor(private readonly handleWebhook: HandlePaymentWebhookUseCase) {}

  @Post('events')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive a signed payment status notification' })
  @ApiOkResponse({ description: 'Authenticated event acknowledged' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid payment event checksum' })
  async event(
    @Body() payload: Record<string, unknown>,
    @Headers('x-event-checksum') checksumHeader?: string,
  ) {
    return match(await this.handleWebhook.execute(payload, checksumHeader), {
      ok: (value) => value,
      err: (error) => { throw error; },
    });
  }
}
