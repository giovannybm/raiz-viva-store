import { Module } from '@nestjs/common';
import { GetPaymentAcceptanceUseCase } from '../../../application/checkout/get-payment-acceptance.use-case';
import { PaymentGatewayModule } from '../../payment/payment-gateway.module';
import { CheckoutController } from '../controllers/checkout.controller';

@Module({
  imports: [PaymentGatewayModule],
  controllers: [CheckoutController],
  providers: [GetPaymentAcceptanceUseCase],
})
export class CheckoutModule {}
