export const ADDRESS_MASK = 'cll*****';
const ADDRESS_KEY = /^(address|addressline|deliveryaddress|shippingaddress|streetaddress|direccion)$/i;
const SECRET_KEY = /(?:password|secret|token|authorization|cookie|cardnumber|cardholder|privatekey|expmonth|expyear)|^(?:pan|cvc|cvv|email|phone|fullname|postalcode|notes|reference|(?:gateway)?transactionid)$/i;
const PAN_SEQUENCE = /\b(?:\d[ -]*?){13,19}\b/g;
const EMAIL = /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g;

export function redactString(input: string): string {
  return input.replace(PAN_SEQUENCE, '[REDACTED_PAN]').replace(EMAIL, '[REDACTED]');
}

export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[REDACTED]';
  if (typeof value === 'string') return redactString(value);
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redactSensitive(item, depth + 1));

  return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
    const normalized = key.normalize('NFD').replace(/[^a-z]/gi, '');
    return [key, ADDRESS_KEY.test(normalized) ? ADDRESS_MASK
      : SECRET_KEY.test(normalized) ? '[REDACTED]' : redactSensitive(entry, depth + 1)];
  }));
}
