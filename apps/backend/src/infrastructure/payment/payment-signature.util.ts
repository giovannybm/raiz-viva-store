import { createHash, timingSafeEqual } from 'node:crypto';

const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

export interface IntegritySignatureInput {
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly integritySecret: string;
}

export interface WebhookChecksumInput {
  readonly data: Record<string, unknown>;
  readonly properties: readonly string[];
  readonly timestamp: number | string;
  readonly eventsSecret: string;
  readonly receivedChecksum: string;
}

/**
 * Computes lowercase hex SHA-256 integrity signature over:
 * `${reference}${amountInCents}${currency}${integritySecret}`
 */
export function computeIntegritySignature(
  input: IntegritySignatureInput,
): string {
  const payload = `${input.reference}${input.amountInCents}${input.currency}${input.integritySecret}`;
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Safely resolves a dot-separated own property path from a webhook event data payload.
 * Rejects empty segments, prototype-pollution keys, inherited properties, and non-primitive values.
 */
export function resolveEventProperty(
  data: Record<string, unknown>,
  propertyPath: string,
): string | null {
  if (typeof propertyPath !== 'string' || propertyPath.length === 0) {
    return null;
  }

  const segments = propertyPath.split('.');
  if (segments.some((segment) => segment.length === 0)) {
    return null;
  }

  let current: unknown = data;

  for (const segment of segments) {
    if (FORBIDDEN_SEGMENTS.has(segment)) {
      return null;
    }

    if (typeof current !== 'object' || current === null) {
      return null;
    }

    if (!Object.prototype.hasOwnProperty.call(current, segment)) {
      return null;
    }

    current = (current as Record<string, unknown>)[segment];
  }

  if (
    current === null ||
    current === undefined ||
    typeof current === 'object' ||
    typeof current === 'function' ||
    typeof current === 'symbol'
  ) {
    return null;
  }

  return String(current);
}

/**
 * Verifies a payment gateway webhook SHA-256 checksum in constant time.
 */
export function verifyWebhookChecksum(input: WebhookChecksumInput): boolean {
  const trimmedSecret =
    typeof input.eventsSecret === 'string' ? input.eventsSecret.trim() : '';
  const trimmedReceived =
    typeof input.receivedChecksum === 'string'
      ? input.receivedChecksum.trim().toLowerCase()
      : '';

  if (
    trimmedSecret.length === 0 ||
    trimmedReceived.length === 0 ||
    !Array.isArray(input.properties) ||
    input.properties.length === 0 ||
    typeof input.data !== 'object' ||
    input.data === null
  ) {
    return false;
  }

  const timestampStr =
    typeof input.timestamp === 'number'
      ? Number.isFinite(input.timestamp)
        ? String(input.timestamp)
        : ''
      : typeof input.timestamp === 'string'
        ? input.timestamp.trim()
        : '';

  if (timestampStr.length === 0) {
    return false;
  }

  const resolvedValues: string[] = [];
  for (const propPath of input.properties) {
    const resolved = resolveEventProperty(input.data, propPath);
    if (resolved === null) {
      return false;
    }
    resolvedValues.push(resolved);
  }

  const raw = `${resolvedValues.join('')}${timestampStr}${trimmedSecret}`;
  const expectedHex = createHash('sha256').update(raw, 'utf8').digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const receivedBuf = Buffer.from(trimmedReceived, 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, receivedBuf);
}
