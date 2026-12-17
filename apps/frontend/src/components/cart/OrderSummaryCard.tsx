import { CreditCard, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { formatCOP } from '@/lib/format-currency';
import type { CartPricingSummary } from '@/store/slices/cart.slice';

export interface OrderSummaryCardProps {
  pricing: CartPricingSummary;
  itemCount: number;
  onCheckoutClick: () => void;
}

export function OrderSummaryCard({
  pricing,
  itemCount,
  onCheckoutClick,
}: OrderSummaryCardProps) {
  const isEmpty = itemCount === 0;
  const shippingLabel = isEmpty
    ? formatCOP(0)
    : pricing.shippingCents === 0
      ? 'Gratis'
      : formatCOP(pricing.shippingCents);

  return (
    <aside
      aria-label="Resumen del pedido"
      className="rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-6 lg:sticky lg:top-24"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-serif text-2xl font-semibold leading-[1.2] text-[#1B1C1B]">
          Resumen del pedido
        </h2>
        {itemCount > 0 && (
          <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
            {itemCount === 1 ? '1 producto' : `${itemCount} productos`}
          </span>
        )}
      </div>

      <dl className="mt-6 space-y-3 text-sm text-[#1B1C1B]">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-[#424844]">Subtotal</dt>
          <dd className="font-mono tabular-nums">
            {formatCOP(pricing.subtotalCents)}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-4">
          <dt className="text-[#424844]">Tarifa base</dt>
          <dd className="font-mono tabular-nums">
            {formatCOP(pricing.baseFeeCents)}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-4">
          <dt className="text-[#424844]">Envío ecológico</dt>
          <dd
            className={
              !isEmpty && pricing.shippingCents === 0
                ? 'font-semibold text-[#192F23]'
                : 'font-mono tabular-nums'
            }
          >
            {shippingLabel}
          </dd>
        </div>
      </dl>

      <Separator className="my-5 bg-[#C2C8C2]" />

      <div className="flex items-baseline justify-between gap-4">
        <div>
          <p className="text-base font-semibold text-[#1B1C1B]">Total</p>
          <p className="text-xs text-[#424844]">IVA incluido</p>
        </div>
        <p className="font-mono text-lg font-semibold text-[#1B1C1B] tabular-nums">
          {formatCOP(pricing.totalCents)}
        </p>
      </div>

      <Button
        type="button"
        size="lg"
        disabled={isEmpty}
        onClick={onCheckoutClick}
        className="mt-6 w-full gap-2"
      >
        <CreditCard className="size-4" aria-hidden="true" />
        Pagar con tarjeta de crédito
      </Button>

      <div className="mt-4 flex items-center justify-center gap-2 text-center text-xs text-[#424844]">
        <ShieldCheck
          className="size-4 shrink-0 text-[#192F23]"
          aria-hidden="true"
        />
        <span>Pago seguro con tarjeta Visa o Mastercard · Cifrado SSL</span>
      </div>
    </aside>
  );
}
