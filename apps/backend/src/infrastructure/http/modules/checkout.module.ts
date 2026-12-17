import { Module } from '@nestjs/common';
import { GetPaymentAcceptanceUseCase } from '../../../application/checkout/get-payment-acceptance.use-case';
import { GetTransactionStatusUseCase } from '../../../application/checkout/get-transaction-status.use-case';
import { HandlePaymentWebhookUseCase } from '../../../application/checkout/handle-payment-webhook.use-case';
import { ProcessCheckoutUseCase } from '../../../application/checkout/process-checkout.use-case';
import { SettleTransactionUseCase } from '../../../application/checkout/settle-transaction.use-case';
import { PRODUCT_REPOSITORY_PORT } from '../../../domain/ports/product.repository.port';
import { TRANSACTION_REPOSITORY_PORT } from '../../../domain/ports/transaction.repository.port';
import { PaymentGatewayModule } from '../../payment/payment-gateway.module';
import { PrismaProductRepository } from '../../persistence/repositories/prisma-product.repository';
import { PrismaTransactionRepository } from '../../persistence/repositories/prisma-transaction.repository';
import { CheckoutController } from '../controllers/checkout.controller';
import { PaymentEventsController } from '../controllers/payment-events.controller';
import { TransactionsController } from '../controllers/transactions.controller';

@Module({
  imports: [PaymentGatewayModule],
  controllers: [CheckoutController, TransactionsController, PaymentEventsController],
  providers: [
    GetPaymentAcceptanceUseCase, ProcessCheckoutUseCase, SettleTransactionUseCase,
    GetTransactionStatusUseCase, HandlePaymentWebhookUseCase,
    { provide: PRODUCT_REPOSITORY_PORT, useClass: PrismaProductRepository },
    { provide: TRANSACTION_REPOSITORY_PORT, useClass: PrismaTransactionRepository },
  ],
})
export class CheckoutModule {}
