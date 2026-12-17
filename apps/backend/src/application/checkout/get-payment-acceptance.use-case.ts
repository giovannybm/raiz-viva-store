import { Inject, Injectable } from '@nestjs/common';
import type { AcceptanceTokensDto } from '@raiz-viva/shared';
import { err, ok, type Result } from '../../domain/common/result';
import { DomainError, PaymentGatewayUnavailableError } from '../../domain/errors/domain.error';
import {
  PAYMENT_GATEWAY_PORT,
  type PaymentGatewayPort,
} from '../../domain/ports/payment-gateway.port';

@Injectable()
export class GetPaymentAcceptanceUseCase {
  constructor(
    @Inject(PAYMENT_GATEWAY_PORT)
    private readonly paymentGateway: PaymentGatewayPort,
  ) {}

  async execute(): Promise<Result<AcceptanceTokensDto, DomainError>> {
    try {
      return ok(await this.paymentGateway.getAcceptanceTokens());
    } catch (error) {
      return err(
        error instanceof DomainError ? error : new PaymentGatewayUnavailableError(),
      );
    }
  }
}
