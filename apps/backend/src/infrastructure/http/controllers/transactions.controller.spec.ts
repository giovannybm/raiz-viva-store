import type { CheckoutResultDto } from '@raiz-viva/shared';
import { minimizePublicTransaction } from './transactions.controller';

describe('minimizePublicTransaction', () => {
  it('masks customer PII and street address while preserving payment/delivery status and COP totals', () => {
    const sample: CheckoutResultDto = {
      transactionId: '11111111-1111-4111-8111-111111111111',
      reference: 'RV-TX-001',
      gatewayTransactionId: 'gw-123',
      status: 'APPROVED',
      statusMessage: null,
      currency: 'COP',
      subtotalCents: 8_900_000,
      baseFeeCents: 300_000,
      shippingFeeCents: 1_200_000,
      totalAmountCents: 10_400_000,
      items: [
        {
          productId: '22222222-2222-4222-8222-222222222222',
          productSlug: 'ashwagandha-ksm66',
          productName: 'Ashwagandha KSM-66 Orgánica',
          quantity: 1,
          unitPriceCents: 8_900_000,
          lineTotalCents: 8_900_000,
        },
      ],
      customer: {
        fullName: 'Sofía Mendoza',
        email: 'sofia.mendoza@example.com',
        phone: '+57 300 123 4567',
      },
      delivery: {
        status: 'CONFIRMED',
        address: 'Calle 100 # 15-20 Apto 401',
        city: 'Bogotá',
        department: 'Bogotá D.C.',
        postalCode: '110111',
        notes: 'Dejar en portería',
      },
      createdAt: '2026-12-18T12:00:00.000Z',
      updatedAt: '2026-12-18T12:00:00.000Z',
    };

    const result = minimizePublicTransaction(sample);

    expect(result.customer).toEqual({
      fullName: 'Sofía ***',
      email: 's***@example.com',
      phone: '**********67',
    });
    expect(result.delivery).toEqual({
      status: 'CONFIRMED',
      address: 'cll*****',
      city: 'Bogotá',
      department: 'Bogotá D.C.',
      postalCode: null,
      notes: null,
    });
    expect(result.totalAmountCents).toBe(10_400_000);
    expect(result.status).toBe('APPROVED');
    expect(result.items).toHaveLength(1);
  });
});
