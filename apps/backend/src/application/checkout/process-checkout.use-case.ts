import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BASE_FEE_CENTS, CURRENCY, calculateOrderTotalCents, calculateShippingCents,
  type CheckoutResultDto, type CreateCheckoutRequestDto,
} from '@raiz-viva/shared';
import { err, ok, type Result } from '../../domain/common/result';
import {
  DatabaseUnavailableError, DomainError, GatewayTimeoutError, IdempotencyConflictError,
  InsufficientStockError, PaymentFailedError, PaymentGatewayUnavailableError, ProductNotFoundError,
} from '../../domain/errors/domain.error';
import { PAYMENT_GATEWAY_PORT, type PaymentGatewayPort, type PaymentGatewayStatusResult } from '../../domain/ports/payment-gateway.port';
import { PRODUCT_REPOSITORY_PORT, type ProductRepositoryPort } from '../../domain/ports/product.repository.port';
import {
  TRANSACTION_REPOSITORY_PORT,
  type CheckoutAttemptRecord,
  type TransactionRepositoryPort,
} from '../../domain/ports/transaction.repository.port';
import { computeIntegritySignature } from '../../infrastructure/payment/payment-signature.util';
import {
  createDeadlineBudget, defaultBackoffClock, pollWithExponentialBackoff, type BackoffClock,
} from '../common/exponential-backoff';
import { matchesPayment } from './payment-binding';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const POSTGRES_INT_MAX = 2_147_483_647;
const CHECKOUT_POLL_BUDGET_MS = 20_000;
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ATTEMPT_KEY_DOMAIN = 'raiz-viva:checkout-attempt-key:v1';
const FINGERPRINT_VERSION = 'v1';
const FINGERPRINT_DOMAIN = 'raiz-viva:checkout-request-fingerprint:v1';

function computeAttemptKeyDigest(canonicalKey: string): string {
  return createHash('sha256')
    .update(`${ATTEMPT_KEY_DOMAIN}:${canonicalKey}`)
    .digest('hex');
}

function computeRequestFingerprint(
  input: CreateCheckoutRequestDto,
  sortedQuantities: readonly (readonly [string, number])[],
  integritySecret: string,
): string {
  const canonicalPayload = JSON.stringify([
    FINGERPRINT_DOMAIN,
    sortedQuantities,
    [input.customer.fullName, input.customer.email, input.customer.phone],
    [
      input.delivery.address,
      input.delivery.city,
      input.delivery.department,
      input.delivery.postalCode ?? null,
      input.delivery.notes ?? null,
    ],
    input.installments,
    input.cardToken,
    input.acceptanceToken,
    input.acceptPersonalAuth,
  ]);
  const mac = createHmac('sha256', integritySecret)
    .update(canonicalPayload)
    .digest('hex');
  return `${FINGERPRINT_VERSION}:${mac}`;
}

function fingerprintsMatch(stored: string | null, expected: string): boolean {
  if (!stored) return false;
  const storedBuf = Buffer.from(stored, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (storedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(storedBuf, expectedBuf);
}

@Injectable()
export class ProcessCheckoutUseCase {
  constructor(
    @Inject(PRODUCT_REPOSITORY_PORT) private readonly products: ProductRepositoryPort,
    @Inject(TRANSACTION_REPOSITORY_PORT) private readonly transactions: TransactionRepositoryPort,
    @Inject(PAYMENT_GATEWAY_PORT) private readonly gateway: PaymentGatewayPort,
    private readonly settle: SettleTransactionUseCase,
    private readonly config: ConfigService,
    @Optional() private readonly clock: BackoffClock = defaultBackoffClock,
  ) {}

  async execute(
    input: CreateCheckoutRequestDto,
    idempotencyKey: string,
  ): Promise<Result<CheckoutResultDto, DomainError>> {
    const integritySecret = this.config.get<string>('PAYMENT_INTEGRITY_SECRET')?.trim();
    if (!integritySecret) {
      return err(new PaymentGatewayUnavailableError('Payment gateway integrity secret is not configured'));
    }

    if (typeof idempotencyKey !== 'string' || !UUID_V4_PATTERN.test(idempotencyKey)) {
      return err(new DomainError('VALIDATION_ERROR', 400, 'A single valid UUIDv4 Idempotency-Key header is required'));
    }

    const quantities = new Map<string, number>();
    for (const { productId, quantity } of input.items) {
      const id = productId.toLowerCase();
      quantities.set(id, (quantities.get(id) ?? 0) + quantity);
    }
    const sortedQuantities = [...quantities.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    const attemptKeyDigest = computeAttemptKeyDigest(idempotencyKey.toLowerCase());
    const requestFingerprint = computeRequestFingerprint(input, sortedQuantities, integritySecret);
    const resolveExisting = (existing: CheckoutAttemptRecord): Result<CheckoutResultDto, DomainError> =>
      fingerprintsMatch(existing.requestFingerprint, requestFingerprint)
        ? ok(existing.transaction)
        : err(new IdempotencyConflictError());

    try {
      // Check durable attempt claim before live catalog/stock checks so matching replays
      // succeed even after stock depletion or catalog price changes (D-16).
      const existing = await this.transactions.findByAttemptKeyDigest(attemptKeyDigest);
      if (existing) return resolveExisting(existing);

      const products = new Map((await this.products.findManyByIds(sortedQuantities.map(([id]) => id)))
        .map((product) => [product.id, product]));
      const items = [];
      let subtotalCents = 0;
      for (const [productId, quantity] of sortedQuantities) {
        const product = products.get(productId);
        if (!product || quantity > product.stock) {
          // Recheck on preflight rejection in case a concurrent owner committed and settled stock meanwhile.
          const raced = await this.transactions.findByAttemptKeyDigest(attemptKeyDigest);
          if (raced) return resolveExisting(raced);
          return err(
            !product
              ? new ProductNotFoundError(undefined, { productId })
              : new InsufficientStockError(undefined, { productId }),
          );
        }
        subtotalCents += product.priceCents * quantity;
        items.push({ productId, quantity, unitPriceCents: product.priceCents });
      }

      const totalAmountCents = calculateOrderTotalCents(subtotalCents);
      if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0 || totalAmountCents > POSTGRES_INT_MAX) {
        return err(new DomainError('VALIDATION_ERROR', 400, 'Order total is outside the supported range'));
      }
      const reference = `RV-TX-${randomUUID()}`;
      const { customer, delivery } = input;
      const claim = await this.transactions.claimPending({
        reference, currency: CURRENCY, subtotalCents, baseFeeCents: BASE_FEE_CENTS,
        shippingFeeCents: calculateShippingCents(subtotalCents), totalAmountCents, customer, delivery, items,
        attemptKeyDigest, requestFingerprint,
      });
      if (claim.outcome === 'EXISTING') {
        return resolveExisting({
          transaction: claim.transaction,
          requestFingerprint: claim.requestFingerprint,
        });
      }
      const pending = claim.transaction;
      const { transactionId } = pending;

      let created: PaymentGatewayStatusResult;
      try {
        created = await this.gateway.createCardTransaction({
          reference, amountInCents: totalAmountCents, currency: CURRENCY,
          customerEmail: customer.email, customerFullName: customer.fullName, customerPhone: customer.phone,
          shippingAddress: {
            addressLine1: delivery.address, city: delivery.city, department: delivery.department,
            country: 'CO', phoneNumber: customer.phone, postalCode: delivery.postalCode,
          },
          cardToken: input.cardToken, installments: input.installments,
          acceptanceToken: input.acceptanceToken, acceptPersonalAuth: input.acceptPersonalAuth,
          integritySignature: computeIntegritySignature({ reference, amountInCents: totalAmountCents, currency: CURRENCY, integritySecret }),
        });
      } catch (error) {
        if (error instanceof PaymentFailedError) {
          return await this.settle.execute({
            transactionId, status: 'ERROR', statusMessage: 'PAYMENT_FAILED',
          });
        }
        const pendingReason = error instanceof GatewayTimeoutError
          ? 'GATEWAY_TIMEOUT'
          : 'PAYMENT_CONFIRMATION_PENDING';
        return ok(await this.transactions.recordPendingReason(transactionId, pendingReason));
      }

      if (!matchesPayment(pending, created)) {
        return ok(await this.transactions.recordPendingReason(transactionId, 'PAYMENT_CONFIRMATION_PENDING'));
      }
      const gatewayId = created.gatewayTransactionId;
      const attached = await this.transactions.attachGatewayTransactionId(transactionId, gatewayId);
      if (attached.status !== 'PENDING') return ok(attached);

      let outcome = created;
      if (created.status === 'PENDING') {
        const budget = createDeadlineBudget(CHECKOUT_POLL_BUDGET_MS, this.clock);
        try {
          const polled = await pollWithExponentialBackoff(async () => {
            const result = await this.gateway.getTransactionStatus(gatewayId, budget);
            // Stop polling and reject explicitly if a successful read is for a different payment.
            return { result, matches: matchesPayment(attached, result, gatewayId) };
          }, {
            maxAttempts: this.config.get<number>('PAYMENT_POLL_MAX_ATTEMPTS') ?? 6,
            baseDelayMs: this.config.get<number>('PAYMENT_POLL_BASE_DELAY_MS') ?? 500,
            maxDelayMs: this.config.get<number>('PAYMENT_POLL_MAX_DELAY_MS') ?? 8000,
            isTerminal: ({ result, matches }) => !matches || result.status !== 'PENDING',
            clock: this.clock,
            budget,
          });
          if (!polled.timedOut) {
            if (!polled.value.matches) return err(new PaymentGatewayUnavailableError());
            outcome = polled.value.result;
          }
        } catch (error) {
          if (!(error instanceof PaymentGatewayUnavailableError)) return err(new PaymentGatewayUnavailableError());
          // The read's transport retries or shared polling budget are exhausted. Keep the order recoverable.
        }
      }

      if (outcome.status === 'PENDING') {
        const latest = await this.transactions.findByIdWithDetails(transactionId);
        return ok(latest ?? attached);
      }

      return await this.settle.execute({
        transactionId, status: outcome.status,
        statusMessage: outcome.status === 'APPROVED' ? null : outcome.status,
      });
    } catch (error) {
      return err(error instanceof DomainError ? error : new DatabaseUnavailableError());
    }
  }
}
