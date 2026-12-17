import { deliveryStatusSchema, type CheckoutResultDto } from '@raiz-viva/shared';
import type { Prisma } from '../../../generated/prisma/client';

export const TRANSACTION_DETAILS_INCLUDE = {
  customer: true,
  delivery: true,
  items: { include: { product: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.TransactionInclude;

type TransactionDetails = Prisma.TransactionGetPayload<{
  include: typeof TRANSACTION_DETAILS_INCLUDE;
}>;

export function mapPrismaTransactionToCheckoutResult(
  record: TransactionDetails,
): CheckoutResultDto {
  return {
    transactionId: record.id,
    reference: record.reference,
    gatewayTransactionId: record.gatewayTransactionId,
    status: record.status,
    statusMessage: record.statusMessage,
    currency: record.currency,
    subtotalCents: record.subtotalCents,
    baseFeeCents: record.baseFeeCents,
    shippingFeeCents: record.shippingFeeCents,
    totalAmountCents: record.totalAmountCents,
    customer: {
      fullName: record.customer.fullName,
      email: record.customer.email,
      phone: record.customer.phone,
    },
    delivery: {
      address: record.delivery.address,
      city: record.delivery.city,
      department: record.delivery.department,
      postalCode: record.delivery.postalCode,
      notes: record.delivery.notes,
      status: deliveryStatusSchema.parse(record.delivery.status),
    },
    items: record.items.map((item) => ({
      productId: item.productId,
      productName: item.product.name,
      productSlug: item.product.slug,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.lineTotalCents,
    })),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
