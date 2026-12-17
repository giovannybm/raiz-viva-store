import { createHash } from 'node:crypto';
import {
  computeIntegritySignature,
  resolveEventProperty,
  verifyWebhookChecksum,
} from './payment-signature.util';

describe('payment-signature.util', () => {
  describe('computeIntegritySignature', () => {
    it('matches the official SHA-256 integrity signature test vector', () => {
      const signature = computeIntegritySignature({
        reference: 'sk8-438k4-xmxm392-sn2m',
        amountInCents: 2490000,
        currency: 'COP',
        integritySecret: 'prod_integrity_Z5mMke9x0k8gpErbDqwrJXMqsI6SFli6',
      });

      expect(signature).toBe(
        '37c8407747e595535433ef8f6a811d853cd943046624a0ec04662b17bbf33bf5',
      );
    });
  });

  describe('resolveEventProperty', () => {
    it('resolves nested own properties and returns null for missing paths', () => {
      const data = {
        transaction: {
          id: 'tx-123',
          status: 'APPROVED',
          amount_in_cents: 9200000,
        },
      };

      expect(resolveEventProperty(data, 'transaction.id')).toBe('tx-123');
      expect(resolveEventProperty(data, 'transaction.status')).toBe('APPROVED');
      expect(resolveEventProperty(data, 'transaction.amount_in_cents')).toBe(
        '9200000',
      );
      expect(resolveEventProperty(data, 'transaction.missing')).toBeNull();
      expect(resolveEventProperty(data, '')).toBeNull();
      expect(resolveEventProperty(data, 'transaction..id')).toBeNull();
    });

    it('rejects prototype-pollution segments (__proto__, constructor, prototype)', () => {
      const data = {
        transaction: {
          id: 'tx-123',
        },
      };

      expect(resolveEventProperty(data, '__proto__.toString')).toBeNull();
      expect(resolveEventProperty(data, 'constructor.name')).toBeNull();
      expect(resolveEventProperty(data, 'transaction.prototype.x')).toBeNull();
      expect(resolveEventProperty(data, 'transaction.toString')).toBeNull();
    });
  });

  describe('verifyWebhookChecksum', () => {
    const eventsSecret = 'test_events_secret_12345';
    const timestamp = 1747673128;
    const properties = [
      'transaction.id',
      'transaction.status',
      'transaction.amount_in_cents',
    ];
    const baseData = {
      transaction: {
        id: '1234-1610641025-49201',
        status: 'APPROVED',
        amount_in_cents: 9200000,
      },
    };

    const validChecksum = createHash('sha256')
      .update(
        `1234-1610641025-49201APPROVED9200000${timestamp}${eventsSecret}`,
        'utf8',
      )
      .digest('hex');

    it('returns true for a valid transaction.updated event (case-insensitive hex)', () => {
      expect(
        verifyWebhookChecksum({
          data: baseData,
          properties,
          timestamp,
          eventsSecret,
          receivedChecksum: validChecksum,
        }),
      ).toBe(true);

      expect(
        verifyWebhookChecksum({
          data: baseData,
          properties,
          timestamp,
          eventsSecret,
          receivedChecksum: validChecksum.toUpperCase(),
        }),
      ).toBe(true);
    });

    it('returns false on tampered amount, tampered status, wrong secret, empty secret, empty properties, or mismatched length', () => {
      // Tampered amount
      expect(
        verifyWebhookChecksum({
          data: {
            transaction: {
              ...baseData.transaction,
              amount_in_cents: 100,
            },
          },
          properties,
          timestamp,
          eventsSecret,
          receivedChecksum: validChecksum,
        }),
      ).toBe(false);

      // Tampered status
      expect(
        verifyWebhookChecksum({
          data: {
            transaction: {
              ...baseData.transaction,
              status: 'DECLINED',
            },
          },
          properties,
          timestamp,
          eventsSecret,
          receivedChecksum: validChecksum,
        }),
      ).toBe(false);

      // Wrong secret
      expect(
        verifyWebhookChecksum({
          data: baseData,
          properties,
          timestamp,
          eventsSecret: 'wrong_secret',
          receivedChecksum: validChecksum,
        }),
      ).toBe(false);

      // Empty secret
      expect(
        verifyWebhookChecksum({
          data: baseData,
          properties,
          timestamp,
          eventsSecret: '   ',
          receivedChecksum: validChecksum,
        }),
      ).toBe(false);

      // Empty properties array
      expect(
        verifyWebhookChecksum({
          data: baseData,
          properties: [],
          timestamp,
          eventsSecret,
          receivedChecksum: validChecksum,
        }),
      ).toBe(false);

      // Mismatched buffer length
      expect(
        verifyWebhookChecksum({
          data: baseData,
          properties,
          timestamp,
          eventsSecret,
          receivedChecksum: 'abc123',
        }),
      ).toBe(false);
    });

    it('returns false when signature.properties contains prototype-pollution paths', () => {
      const maliciousPaths = [
        '__proto__.toString',
        'constructor.name',
        'transaction.prototype.x',
      ];

      for (const path of maliciousPaths) {
        expect(
          verifyWebhookChecksum({
            data: baseData,
            properties: [path],
            timestamp,
            eventsSecret,
            receivedChecksum: validChecksum,
          }),
        ).toBe(false);
      }
    });
  });
});
