import type { CheckoutResultDto } from '@raiz-viva/shared';
import type { PaymentGatewayStatusResult } from '../../domain/ports/payment-gateway.port';

export function matchesPayment(
  order: Pick<CheckoutResultDto, 'reference' | 'currency' | 'totalAmountCents'>,
  payment: Omit<PaymentGatewayStatusResult, 'status'>,
  expectedGatewayId?: string,
): boolean {
  return typeof payment.gatewayTransactionId === 'string' &&
    payment.gatewayTransactionId.trim().length > 0 &&
    (expectedGatewayId === undefined || payment.gatewayTransactionId === expectedGatewayId) &&
    payment.reference === order.reference &&
    payment.currency === order.currency &&
    payment.amountInCents === order.totalAmountCents;
}
