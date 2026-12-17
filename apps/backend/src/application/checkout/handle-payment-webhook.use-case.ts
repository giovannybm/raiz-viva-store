import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TransactionStatus } from '@raiz-viva/shared';
import { err, ok, type Result } from '../../domain/common/result';
import { DatabaseUnavailableError, DomainError, InvalidWebhookSignatureError, PaymentGatewayUnavailableError } from '../../domain/errors/domain.error';
import { PAYMENT_GATEWAY_PORT, type PaymentGatewayPort, type PaymentGatewayStatusResult } from '../../domain/ports/payment-gateway.port';
import { TRANSACTION_REPOSITORY_PORT, type TransactionRepositoryPort } from '../../domain/ports/transaction.repository.port';
import { verifyWebhookChecksum } from '../../infrastructure/payment/payment-signature.util';
import { matchesPayment } from './payment-binding';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const SETTLEMENT_FIELDS = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
const TERMINAL_STATUSES: ReadonlySet<unknown> = new Set([
  TransactionStatus.APPROVED, TransactionStatus.DECLINED, TransactionStatus.VOIDED, TransactionStatus.ERROR,
]);
const ignored = { received: true, processed: false } as const;

type PaymentEventAck = typeof ignored | {
  received: true;
  processed: true;
  transactionId: string;
  status: TransactionStatus;
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function own(value: Record<string, unknown> | undefined, key: string): unknown {
  return value && Object.hasOwn(value, key) ? value[key] : undefined;
}

@Injectable()
export class HandlePaymentWebhookUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY_PORT) private readonly transactions: TransactionRepositoryPort,
    @Inject(PAYMENT_GATEWAY_PORT) private readonly gateway: PaymentGatewayPort,
    private readonly settle: SettleTransactionUseCase,
    private readonly config: ConfigService,
  ) {}

  async execute(payload: Record<string, unknown>, checksumHeader?: string): Promise<Result<PaymentEventAck, DomainError>> {
    const body = record(payload);
    const event = own(body, 'event');
    const data = record(own(body, 'data'));
    const signature = record(own(body, 'signature'));
    const properties = own(signature, 'properties');
    const timestamp = own(body, 'timestamp');
    const bodyChecksum = own(signature, 'checksum');
    if (typeof event !== 'string' || !data || !Array.isArray(properties) ||
        properties.length > 32 || !properties.every((path) => typeof path === 'string') ||
        (typeof timestamp !== 'number' && typeof timestamp !== 'string') ||
        (bodyChecksum !== undefined && typeof bodyChecksum !== 'string')) {
      return err(new InvalidWebhookSignatureError());
    }

    const eventsSecret = this.config.get<string>('PAYMENT_EVENTS_SECRET') ?? '';
    const checksumValid = (receivedChecksum: string) => verifyWebhookChecksum({
      data, properties, timestamp, eventsSecret, receivedChecksum,
    });
    if (!checksumValid(checksumHeader ?? bodyChecksum ?? '') ||
        (checksumHeader !== undefined && bodyChecksum !== undefined && !checksumValid(bodyChecksum))) {
      return err(new InvalidWebhookSignatureError());
    }
    if (event !== 'transaction.updated') return ok(ignored);
    if (!SETTLEMENT_FIELDS.every((path) => properties.includes(path))) return err(new InvalidWebhookSignatureError());

    const transaction = record(own(data, 'transaction'));
    const gatewayTransactionId = own(transaction, 'id');
    const reference = own(transaction, 'reference');
    const currency = own(transaction, 'currency');
    const amountInCents = own(transaction, 'amount_in_cents');
    const status = own(transaction, 'status');
    if (typeof gatewayTransactionId !== 'string' || typeof reference !== 'string' ||
        !gatewayTransactionId.trim() || !reference.trim() || typeof currency !== 'string' ||
        typeof amountInCents !== 'number' || !Number.isSafeInteger(amountInCents) || amountInCents <= 0 ||
        !TERMINAL_STATUSES.has(status)) return ok(ignored);

    try {
      const order = await this.transactions.findByGatewayTransactionId(gatewayTransactionId) ??
        await this.transactions.findByReferenceWithDetails(reference);
      if (!order || !matchesPayment(order, { gatewayTransactionId, reference, currency, amountInCents },
        order.gatewayTransactionId ?? undefined)) return ok(ignored);

      const processed = (actualStatus: TransactionStatus): PaymentEventAck => ({
        received: true, processed: true, transactionId: order.transactionId, status: actualStatus,
      });
      if (order.status !== 'PENDING') {
        return ok(order.gatewayTransactionId === gatewayTransactionId ? processed(order.status) : ignored);
      }

      // The standard checksum does not sign reference/currency. An unbound reference
      // is only a lookup hint; establish its identity through the authenticated API.
      // Alternate signed layouts also require corroboration: the checksum format has
      // no separators, so a variable-width timestamp or extra fields can shift boundaries.
      const standardLayout = properties.length === SETTLEMENT_FIELDS.length &&
        SETTLEMENT_FIELDS.every((path, index) => path === properties[index]) && /^[1-9]\d{9}$/.test(String(timestamp));
      if (!order.gatewayTransactionId || !standardLayout) {
        let verified: PaymentGatewayStatusResult;
        try {
          verified = await this.gateway.getTransactionStatus(gatewayTransactionId);
        } catch {
          return err(new PaymentGatewayUnavailableError());
        }
        if (!matchesPayment(order, verified, gatewayTransactionId) || verified.status !== status) return ok(ignored);
        if (!order.gatewayTransactionId) {
          const attached = await this.transactions.attachGatewayTransactionId(order.transactionId, gatewayTransactionId);
          if (attached.status !== 'PENDING') return ok(processed(attached.status));
        }
      }

      const terminalStatus = status as Exclude<TransactionStatus, 'PENDING'>;
      const settled = await this.settle.execute({
        transactionId: order.transactionId, status: terminalStatus,
        statusMessage: terminalStatus === 'APPROVED' ? null : terminalStatus,
      });
      return settled.ok ? ok(processed(settled.value.status)) : settled;
    } catch (error) {
      return err(error instanceof DomainError ? error : new DatabaseUnavailableError());
    }
  }
}
