import { Inject, Injectable } from '@nestjs/common';
import type { CheckoutResultDto } from '@raiz-viva/shared';
import { err, ok, type Result } from '../../domain/common/result';
import {
  DatabaseUnavailableError, DomainError, PaymentGatewayUnavailableError, TransactionNotFoundError,
} from '../../domain/errors/domain.error';
import { PAYMENT_GATEWAY_PORT, type PaymentGatewayPort, type PaymentGatewayStatusResult } from '../../domain/ports/payment-gateway.port';
import { TRANSACTION_REPOSITORY_PORT, type TransactionRepositoryPort } from '../../domain/ports/transaction.repository.port';
import { matchesPayment } from './payment-binding';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const CHECKOUT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class GetTransactionStatusUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY_PORT) private readonly transactions: TransactionRepositoryPort,
    @Inject(PAYMENT_GATEWAY_PORT) private readonly gateway: PaymentGatewayPort,
    private readonly settle: SettleTransactionUseCase,
  ) {}

  async execute(transactionId: string): Promise<Result<CheckoutResultDto, DomainError>> {
    if (!CHECKOUT_UUID.test(transactionId)) return err(new TransactionNotFoundError());
    try {
      const order = await this.transactions.findByIdWithDetails(transactionId);
      if (!order) return err(new TransactionNotFoundError());
      const gatewayId = order.gatewayTransactionId;
      if (order.status !== 'PENDING' || !gatewayId) return ok(order);

      let payment: PaymentGatewayStatusResult;
      try {
        payment = await this.gateway.getTransactionStatus(gatewayId);
      } catch (error) {
        if (error instanceof PaymentGatewayUnavailableError) return ok(order);
        return err(new PaymentGatewayUnavailableError());
      }
      if (!matchesPayment(order, payment, gatewayId)) return err(new PaymentGatewayUnavailableError());
      return await this.settle.execute({
        transactionId, status: payment.status,
        statusMessage: payment.status === 'APPROVED' || payment.status === 'PENDING' ? null : payment.status,
      });
    } catch (error) {
      return err(error instanceof DomainError ? error : new DatabaseUnavailableError());
    }
  }
}
