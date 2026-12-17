import { Money, calculateOrderTotals } from './money.vo';

describe('Money value object (COP integer cents)', () => {
  describe('Money.fromCents', () => {
    it('creates a valid COP Money instance from non-negative integer cents', () => {
      const money = Money.fromCents(300_000);
      expect(money.cents).toBe(300_000);
      expect(money.currency).toBe('COP');
    });

    it('allows zero cents', () => {
      const zero = Money.fromCents(0);
      expect(zero.cents).toBe(0);
    });

    it('rejects negative values', () => {
      expect(() => Money.fromCents(-1)).toThrow(RangeError);
    });

    it('rejects non-integer values', () => {
      expect(() => Money.fromCents(100.5)).toThrow(RangeError);
      expect(() => Money.fromCents(Number.NaN)).toThrow(RangeError);
      expect(() => Money.fromCents(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    });
  });

  describe('arithmetic', () => {
    it('adds two Money instances without mutating operands', () => {
      const a = Money.fromCents(3_500_000);
      const b = Money.fromCents(1_200_000);
      const sum = a.add(b);

      expect(sum.cents).toBe(4_700_000);
      expect(a.cents).toBe(3_500_000);
      expect(b.cents).toBe(1_200_000);
    });

    it('multiplies Money by a non-negative integer quantity', () => {
      const unit = Money.fromCents(4_500_000);
      expect(unit.multiply(3).cents).toBe(13_500_000);
      expect(unit.multiply(0).cents).toBe(0);
    });

    it('rejects negative or non-integer quantities in multiply', () => {
      const unit = Money.fromCents(4_500_000);
      expect(() => unit.multiply(-1)).toThrow(RangeError);
      expect(() => unit.multiply(1.5)).toThrow(RangeError);
    });
  });

  describe('calculateOrderTotals', () => {
    it('applies base fee ($3.000 COP) and shipping fee ($12.000 COP) below free-shipping threshold', () => {
      const totals = calculateOrderTotals(10_000_000);

      expect(totals).toEqual({
        subtotalCents: 10_000_000,
        baseFeeCents: 300_000,
        shippingFeeCents: 1_200_000,
        totalAmountCents: 11_500_000,
      });
      expect(Object.keys(totals)).not.toContain('taxCents');
    });

    it('waives shipping fee at exact free-shipping threshold ($150.000 COP)', () => {
      const totals = calculateOrderTotals(15_000_000);

      expect(totals).toEqual({
        subtotalCents: 15_000_000,
        baseFeeCents: 300_000,
        shippingFeeCents: 0,
        totalAmountCents: 15_300_000,
      });
    });

    it('waives shipping fee above free-shipping threshold', () => {
      const totals = calculateOrderTotals(22_000_000);

      expect(totals).toEqual({
        subtotalCents: 22_000_000,
        baseFeeCents: 300_000,
        shippingFeeCents: 0,
        totalAmountCents: 22_300_000,
      });
    });

    it('rejects negative or non-integer subtotals', () => {
      expect(() => calculateOrderTotals(-100)).toThrow(RangeError);
      expect(() => calculateOrderTotals(100.25)).toThrow(RangeError);
    });
  });
});
