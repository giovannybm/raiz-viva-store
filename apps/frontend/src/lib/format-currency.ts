const COP_INTEGER_FORMATTER = new Intl.NumberFormat('es-CO', {
  maximumFractionDigits: 0,
});

/**
 * Deterministically formats integer COP cents into Colombian Spanish pesos
 * with an explicit "COP" suffix (e.g. 8_900_000 -> "$89.000 COP").
 * Avoids Intl currency style NBSP inconsistencies across Node/ICU environments.
 */
export function formatCOP(cents: number): string {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  const pesos = Math.round(safeCents / 100);
  const isNegative = pesos < 0;
  const formatted = COP_INTEGER_FORMATTER.format(Math.abs(pesos));
  return isNegative ? `-$${formatted} COP` : `$${formatted} COP`;
}
