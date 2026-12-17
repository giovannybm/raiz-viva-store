import {
  acceptanceTokensSchema,
  checkoutResultSchema,
  type AcceptanceTokensDto,
  type CheckoutResultDto,
  type CreateCheckoutRequestDto,
} from '@raiz-viva/shared';
import { fetchJson } from '@/lib/api-client';

export interface CompensationPendingDetails {
  productId?: string;
  transactionId: string;
  compensationStatus: 'COMPENSATION_PENDING';
}

export async function getAcceptanceTokens(): Promise<AcceptanceTokensDto> {
  const data = await fetchJson<unknown>('/checkout/acceptance');
  return acceptanceTokensSchema.parse(data);
}

export async function submitCheckout(
  payload: CreateCheckoutRequestDto,
  idempotencyKey: string,
): Promise<CheckoutResultDto> {
  const data = await fetchJson<unknown>('/checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
  return checkoutResultSchema.parse(data);
}

export async function getTransactionStatus(
  transactionId: string,
): Promise<CheckoutResultDto> {
  const data = await fetchJson<unknown>(
    `/transactions/${encodeURIComponent(transactionId)}`,
  );
  return checkoutResultSchema.parse(data);
}

export function extractCompensationPending(
  details: unknown,
): CompensationPendingDetails | null {
  if (!details || typeof details !== 'object') {
    return null;
  }

  const candidate = details as Record<string, unknown>;
  if (
    candidate.compensationStatus === 'COMPENSATION_PENDING' &&
    typeof candidate.transactionId === 'string' &&
    candidate.transactionId.length > 0
  ) {
    return {
      transactionId: candidate.transactionId,
      compensationStatus: 'COMPENSATION_PENDING',
      ...(typeof candidate.productId === 'string' && candidate.productId.length > 0
        ? { productId: candidate.productId }
        : {}),
    };
  }

  return null;
}
