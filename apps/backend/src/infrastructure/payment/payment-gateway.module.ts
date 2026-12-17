import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PAYMENT_GATEWAY_PORT } from '../../domain/ports/payment-gateway.port';
import { HttpPaymentGatewayAdapter } from './http-payment-gateway.adapter';

@Module({
  imports: [ConfigModule],
  providers: [
    HttpPaymentGatewayAdapter,
    {
      provide: PAYMENT_GATEWAY_PORT,
      useExisting: HttpPaymentGatewayAdapter,
    },
  ],
  exports: [PAYMENT_GATEWAY_PORT],
})
export class PaymentGatewayModule {}
