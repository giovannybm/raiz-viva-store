import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBadGatewayResponse, ApiBadRequestResponse, ApiConflictResponse, ApiCreatedResponse, ApiHeader, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AcceptanceTokensDto, CheckoutResultDto } from '@raiz-viva/shared';
import { GetPaymentAcceptanceUseCase } from '../../../application/checkout/get-payment-acceptance.use-case';
import { ProcessCheckoutUseCase } from '../../../application/checkout/process-checkout.use-case';
import { match } from '../../../domain/common/result';
import { DomainError } from '../../../domain/errors/domain.error';
import { CreateCheckoutDto } from '../dto/create-checkout.dto';

interface CheckoutHttpRequest {
  readonly rawHeaders?: readonly string[];
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  readonly res?: { setHeader(name: string, value: string): unknown };
}

const UUID_V4_HEADER_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function extractValidatedIdempotencyKey(req: CheckoutHttpRequest): string {
  const rawHeaders = req.rawHeaders;
  let value: string | undefined;
  if (Array.isArray(rawHeaders) && rawHeaders.length > 0) {
    const matches: string[] = [];
    for (let i = 0; i < rawHeaders.length - 1; i += 2) {
      if (rawHeaders[i]?.toLowerCase() === 'idempotency-key') {
        matches.push(rawHeaders[i + 1] ?? '');
      }
    }
    if (matches.length !== 1) {
      throw new DomainError(
        'VALIDATION_ERROR',
        400,
        'A single valid UUIDv4 Idempotency-Key header is required',
      );
    }
    value = matches[0];
  } else {
    const headerValue = req.headers['idempotency-key'];
    if (typeof headerValue !== 'string') {
      throw new DomainError(
        'VALIDATION_ERROR',
        400,
        'A single valid UUIDv4 Idempotency-Key header is required',
      );
    }
    value = headerValue;
  }

  if (!UUID_V4_HEADER_PATTERN.test(value)) {
    throw new DomainError(
      'VALIDATION_ERROR',
      400,
      'A single valid UUIDv4 Idempotency-Key header is required',
    );
  }
  return value.toLowerCase();
}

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
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Client-generated UUIDv4 identifying a single checkout attempt',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOperation({ summary: 'Place a checkout with server-calculated totals and a tokenized card' })
  @ApiCreatedResponse({ description: 'Persisted checkout with the latest payment and delivery status' })
  @ApiBadRequestResponse({ description: 'Invalid checkout payload or Idempotency-Key header' })
  @ApiNotFoundResponse({ description: 'A product was not found' })
  @ApiConflictResponse({ description: 'Insufficient stock or conflicting Idempotency-Key reuse' })
  @ApiBadGatewayResponse({ description: 'Payment gateway unavailable or returned inconsistent transaction details' })
  async checkout(
    @Req() req: CheckoutHttpRequest,
    @Body() dto: CreateCheckoutDto,
  ): Promise<CheckoutResultDto> {
    req.res?.setHeader('Cache-Control', 'no-store');
    const idempotencyKey = extractValidatedIdempotencyKey(req);
    return match(await this.processCheckout.execute(dto, idempotencyKey), {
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
