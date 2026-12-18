const SENSITIVE_KEY_PATTERN =
  /^(password|secret|token|cardtoken|acceptancetoken|acceptpersonalauth|authorization|cookie|pan|cardnumber|cvc|cvv|expmonth|expyear|email|phone|address|fullname|cardholder|privatekey|integritysecret|eventssecret)$/i;

const PAN_SEQUENCE_PATTERN = /\b(?:\d[ -]*?){13,19}\b/g;

export function redactString(input: string): string {
  return input.replace(PAN_SEQUENCE_PATTERN, '[REDACTED_PAN]');
}

export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactString(value);
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, depth + 1));
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitive(entry, depth + 1);
    }
  }
  return out;
}
