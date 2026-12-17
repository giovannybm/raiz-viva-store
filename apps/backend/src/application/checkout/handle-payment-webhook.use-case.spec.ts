import { createHash } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { CheckoutResultDto } from '@raiz-viva/shared';
import { ok } from '../../domain/common/result';
import { PaymentGatewayUnavailableError } from '../../domain/errors/domain.error';
import type { PaymentGatewayPort, PaymentGatewayStatusResult } from '../../domain/ports/payment-gateway.port';
import type { TransactionRepositoryPort } from '../../domain/ports/transaction.repository.port';
import { GetTransactionStatusUseCase } from './get-transaction-status.use-case';
import { HandlePaymentWebhookUseCase } from './handle-payment-webhook.use-case';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const secret = 'fixture-events';
const id = '12345678-1234-4234-8234-123456789abc';
const gatewayId = 'gateway-7';
const pending = {
  transactionId: id, gatewayTransactionId: gatewayId, reference: 'ref-7',
  totalAmountCents: 2_500_000, currency: 'COP', status: 'PENDING',
} as CheckoutResultDto;
const approved: CheckoutResultDto = { ...pending, status: 'APPROVED' };
const payment: PaymentGatewayStatusResult = {
  status: 'APPROVED', gatewayTransactionId: gatewayId, reference: pending.reference,
  amountInCents: pending.totalAmountCents, currency: pending.currency,
};

function event(status = 'APPROVED', amount = pending.totalAmountCents) {
  const timestamp = 1_750_000_000;
  const transaction = { id: gatewayId, status, amount_in_cents: amount, reference: pending.reference, currency: 'COP' };
  return {
    event: 'transaction.updated', data: { transaction }, timestamp,
    signature: {
      properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'],
      checksum: createHash('sha256').update(`${gatewayId}${status}${amount}${timestamp}${secret}`).digest('hex'),
    },
  };
}

function setup(secretOverride = secret) {
  const repo = {
    findByGatewayTransactionId: jest.fn(async (_id: string): Promise<CheckoutResultDto | null> => pending),
    findByReferenceWithDetails: jest.fn(async (_reference: string): Promise<CheckoutResultDto | null> => null),
    findByIdWithDetails: jest.fn(async (_id: string): Promise<CheckoutResultDto | null> => pending),
    attachGatewayTransactionId: jest.fn(async (_id: string, _gatewayId: string) => pending),
  };
  const getter = jest.fn(async (_gatewayId: string) => payment);
  const gateway = { getTransactionStatus: getter } as unknown as PaymentGatewayPort;
  const config = new ConfigService({ PAYMENT_EVENTS_SECRET: secretOverride });
  const transactions = repo as unknown as TransactionRepositoryPort;
  const settle = new SettleTransactionUseCase(transactions);
  jest.spyOn(settle, 'execute').mockResolvedValue(ok(approved));
  return {
    repo, getter, settle,
    webhook: new HandlePaymentWebhookUseCase(transactions, gateway, settle, config),
    status: new GetTransactionStatusUseCase(transactions, gateway, settle),
  };
}

const ack = ok({ received: true, processed: false });
const invalid = { ok: false, error: { code: 'INVALID_WEBHOOK_SIGNATURE', httpStatus: 401 } };

describe('HandlePaymentWebhookUseCase', () => {
  it('rejects an invalid checksum before looking up an order', async () => {
    const { webhook, repo, settle } = setup();
    const payload = event();
    payload.signature.checksum = '0'.repeat(64);
    expect(await webhook.execute(payload)).toMatchObject(invalid);
    expect(repo.findByGatewayTransactionId).not.toHaveBeenCalled();
    expect(settle.execute).not.toHaveBeenCalled();
  });

  it('rejects missing checksums, conflicting header and body, and blank secrets', async () => {
    const { webhook } = setup();
    const { signature, ...payload } = event();
    expect(await webhook.execute({ ...payload, signature: { properties: signature.properties } })).toMatchObject(invalid);
    expect(await webhook.execute(event(), 'f'.repeat(64))).toMatchObject(invalid);
    expect(await setup('   ').webhook.execute(event())).toMatchObject(invalid);
  });

  it('supports a header-only checksum and matching checksums irrespective of case', async () => {
    const { webhook, settle, getter } = setup();
    const { signature, ...payload } = event();
    const result = ok({ received: true, processed: true, transactionId: id, status: 'APPROVED' });
    expect(await webhook.execute({ ...payload, signature: { properties: signature.properties } }, signature.checksum)).toEqual(result);
    expect(await webhook.execute(event(), signature.checksum.toUpperCase())).toEqual(result);
    expect(settle.execute).toHaveBeenCalledTimes(2);
    expect(settle.execute).toHaveBeenCalledWith(expect.objectContaining({ transactionId: id, status: 'APPROVED' }));
    expect(getter).not.toHaveBeenCalled();
  });

  it('rejects unsigned status, prototype paths, and tampering with signed values', async () => {
    const { webhook, repo } = setup();
    for (const path of ['transaction.__proto__', 'transaction.constructor', 'transaction.prototype']) {
      const payload = event();
      payload.signature.properties.push(path);
      expect(await webhook.execute(payload)).toMatchObject(invalid);
    }
    const omitted = event();
    omitted.signature.properties = ['transaction.id', 'transaction.amount_in_cents'];
    omitted.signature.checksum = createHash('sha256').update(`${gatewayId}${pending.totalAmountCents}${omitted.timestamp}${secret}`).digest('hex');
    expect(await webhook.execute(omitted)).toMatchObject(invalid);
    const tampered = event('DECLINED');
    tampered.data.transaction.status = 'APPROVED';
    expect(await webhook.execute(tampered)).toMatchObject(invalid);
    expect(repo.findByGatewayTransactionId).not.toHaveBeenCalled();
  });

  it('acknowledges irrelevant, pending, and unknown events without settling', async () => {
    const { webhook, repo, settle, getter } = setup();
    expect(await webhook.execute({ ...event(), event: 'another.event' })).toEqual(ack);
    expect(await webhook.execute(event('PENDING'))).toEqual(ack);
    expect(repo.findByGatewayTransactionId).not.toHaveBeenCalled();
    repo.findByGatewayTransactionId.mockResolvedValue(null);
    expect(await webhook.execute(event())).toEqual(ack);
    expect(repo.findByReferenceWithDetails).toHaveBeenCalledWith(pending.reference);
    expect(settle.execute).not.toHaveBeenCalled();
    expect(getter).not.toHaveBeenCalled();
  });

  it('does not settle an order with mismatched amount, reference, currency, or attached gateway ID', async () => {
    const { webhook, repo, settle, getter } = setup();
    expect(await webhook.execute(event('APPROVED', 100))).toEqual(ack);
    const payload = event();
    payload.data.transaction.reference = 'different-ref';
    expect(await webhook.execute(payload)).toEqual(ack);
    payload.data.transaction.reference = pending.reference;
    payload.data.transaction.currency = 'USD';
    expect(await webhook.execute(payload)).toEqual(ack);
    repo.findByGatewayTransactionId.mockResolvedValue(null);
    repo.findByReferenceWithDetails.mockResolvedValue({ ...pending, gatewayTransactionId: 'other-gateway-id' });
    expect(await webhook.execute(event())).toEqual(ack);
    expect(settle.execute).not.toHaveBeenCalled();
    expect(getter).not.toHaveBeenCalled();
  });

  it('requires an authenticated gateway read before claiming an unbound reference and rejects individual field mismatches', async () => {
    const { webhook, repo, getter, settle } = setup();
    repo.findByGatewayTransactionId.mockResolvedValue(null);
    repo.findByReferenceWithDetails.mockResolvedValue({ ...pending, gatewayTransactionId: null });

    const mismatches: Partial<PaymentGatewayStatusResult>[] = [
      { gatewayTransactionId: 'other-gateway-id' },
      { reference: 'different-ref' },
      { amountInCents: pending.totalAmountCents + 1 },
      { currency: 'USD' },
      { status: 'DECLINED' },
    ];
    for (const mismatch of mismatches) {
      getter.mockResolvedValueOnce({ ...payment, ...mismatch });
      expect(await webhook.execute(event())).toEqual(ack);
    }
    expect(repo.attachGatewayTransactionId).not.toHaveBeenCalled();
    expect(settle.execute).not.toHaveBeenCalled();

    expect(await webhook.execute(event())).toMatchObject({ ok: true, value: { processed: true, status: 'APPROVED' } });
    expect(getter).toHaveBeenCalledWith(gatewayId);
    expect(repo.attachGatewayTransactionId).toHaveBeenCalledWith(id, gatewayId);
    expect(settle.execute).toHaveBeenCalledTimes(1);
  });

  it('corroborates a nonstandard signed layout before settling', async () => {
    const { webhook, repo, getter, settle } = setup();
    const payload = event();
    const signed = String(payload.data.transaction.amount_in_cents) + payload.timestamp;
    payload.data.transaction.amount_in_cents = Number(signed.slice(0, -9));
    payload.timestamp = Number(signed.slice(-9));
    repo.findByGatewayTransactionId.mockResolvedValue({ ...pending, totalAmountCents: payload.data.transaction.amount_in_cents });
    expect(await webhook.execute(payload)).toEqual(ack);
    expect(getter).toHaveBeenCalledWith(gatewayId);
    expect(settle.execute).not.toHaveBeenCalled();
  });

  it('acknowledges a late duplicate without a second settlement call once terminal', async () => {
    const { webhook, repo, settle } = setup();
    repo.findByGatewayTransactionId.mockResolvedValueOnce(pending).mockResolvedValueOnce(approved);
    const first = await webhook.execute(event());
    expect(first).toMatchObject({ ok: true, value: { processed: true } });
    expect(await webhook.execute(event())).toEqual(first);
    expect(settle.execute).toHaveBeenCalledTimes(1);
  });
});

describe('GetTransactionStatusUseCase', () => {
  it('rejects malformed and missing UUIDs without sending invalid identifiers to PostgreSQL', async () => {
    const { status, repo, getter } = setup();
    expect(await status.execute('not-a-uuid')).toMatchObject({ ok: false, error: { code: 'TRANSACTION_NOT_FOUND' } });
    expect(repo.findByIdWithDetails).not.toHaveBeenCalled();
    repo.findByIdWithDetails.mockResolvedValue(null);
    expect(await status.execute(id)).toMatchObject({ ok: false, error: { code: 'TRANSACTION_NOT_FOUND' } });
    expect(getter).not.toHaveBeenCalled();
  });

  it('returns an already terminal payment or an unbound pending payment without a gateway call', async () => {
    const { status, repo, getter } = setup();
    repo.findByIdWithDetails.mockResolvedValueOnce(approved).mockResolvedValueOnce({ ...pending, gatewayTransactionId: null });
    expect(await status.execute(id)).toEqual(ok(approved));
    expect(await status.execute(id)).toEqual(ok({ ...pending, gatewayTransactionId: null }));
    expect(getter).not.toHaveBeenCalled();
  });

  it('settles only a bound terminal gateway result', async () => {
    const { status, getter, settle } = setup();
    getter.mockResolvedValueOnce({ ...payment, gatewayTransactionId: 'other' });
    expect(await status.execute(id)).toMatchObject({ ok: false, error: { code: 'PAYMENT_GATEWAY_UNAVAILABLE' } });
    expect(settle.execute).not.toHaveBeenCalled();
    expect(await status.execute(id)).toEqual(ok(approved));
    expect(settle.execute).toHaveBeenCalledWith(expect.objectContaining({ transactionId: id, status: 'APPROVED' }));
  });

  it('returns persisted pending status when the gateway is unavailable', async () => {
    const { status, getter, settle } = setup();
    getter.mockRejectedValue(new PaymentGatewayUnavailableError());
    expect(await status.execute(id)).toEqual(ok(pending));
    expect(settle.execute).not.toHaveBeenCalled();
  });
});
