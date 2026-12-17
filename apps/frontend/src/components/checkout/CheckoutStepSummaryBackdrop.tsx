import { CreditCard, Lock, MapPin } from 'lucide-react';
import type { CustomerInputDto, DeliveryInputDto } from '@raiz-viva/shared';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { CardBrandBadge } from '@/components/checkout/CardBrandBadge';
import type { CardBrand } from '@/lib/card-validation';
import { formatCOP } from '@/lib/format-currency';
import type {
  CartPricingSummary,
  HydratedCartItem,
} from '@/store/slices/cart.slice';

export interface CheckoutStepSummaryBackdropProps {
  items: HydratedCartItem[];
  pricing: CartPricingSummary;
  customer: CustomerInputDto;
  delivery: DeliveryInputDto;
  maskedCard: { brand: CardBrand; last4: string } | null;
  installments: number;
  isSubmitting: boolean;
  onEditDetails: () => void;
  onConfirmPay: () => void;
}

export function CheckoutStepSummaryBackdrop({
  items,
  pricing,
  customer,
  delivery,
  maskedCard,
  installments,
  isSubmitting,
  onEditDetails,
  onConfirmPay,
}: CheckoutStepSummaryBackdropProps) {
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const formattedTotal = formatCOP(pricing.totalCents);
  const shippingLabel =
    pricing.shippingCents === 0 ? 'Gratis' : formatCOP(pricing.shippingCents);
  const installmentsLabel =
    installments === 1 ? '1 cuota' : `${installments} cuotas`;

  return (
    <div data-slot="checkout-step-summary-backdrop">
      {/* Material-Style Backdrop — Back Layer (#192F23 Deep Botanical Forest) */}
      <div
        data-slot="backdrop-back-layer"
        className="bg-[#192F23] px-4 pb-10 pt-6 text-white sm:px-8"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#DDF7E5]">
          Resumen de tu pedido
        </p>
        <h2 className="mt-1 font-serif text-[28px] font-semibold leading-[1.15] text-white sm:text-[36px]">
          Revisa los detalles antes de confirmar
        </h2>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="font-mono text-[28px] font-normal leading-[1.15] tabular-nums text-white sm:text-[36px]">
            {formattedTotal}
          </p>
          <span className="text-xs text-[#DDF7E5]">IVA incluido</span>
        </div>
      </div>

      {/* Material-Style Backdrop — Elevated Front Sheet (#FFFFFF) */}
      <div
        data-slot="backdrop-front-sheet"
        className="relative mx-0 -mt-4 mb-6 rounded-t-[6px] border border-[#C2C8C2] bg-white p-4 shadow-sm sm:mx-6 sm:rounded-[6px] sm:p-6 lg:mx-8 lg:p-8"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#C2C8C2] sm:hidden"
        />

        <h3 className="mb-6 font-serif text-2xl font-semibold leading-[1.2] text-[#1B1C1B]">
          Verifica antes de confirmar
        </h3>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* Left 7 columns — Items + Delivery & Masked Payment Method */}
          <div className="min-w-0 space-y-6 lg:col-span-7">
            {/* Selected Products */}
            <section aria-labelledby="summary-selected-items">
              <div className="mb-3 flex items-baseline justify-between gap-2">
                <h4
                  id="summary-selected-items"
                  className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]"
                >
                  Productos seleccionados
                </h4>
                <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                  {totalUnits === 1 ? '1 producto' : `${totalUnits} productos`}
                </span>
              </div>

              <ul className="divide-y divide-[#C2C8C2] rounded-[4px] border border-[#C2C8C2] bg-white px-4">
                {items.map((item) => (
                  <li
                    key={item.productId}
                    className="flex items-start justify-between gap-3 py-3.5"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <img
                        src={item.product.imageUrl}
                        alt={item.product.name}
                        className="h-16 w-14 shrink-0 rounded-[2px] border border-[#C2C8C2] object-cover"
                      />
                      <div className="min-w-0">
                        <p className="break-words text-base font-semibold leading-[1.35] text-[#1B1C1B]">
                          {item.product.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#424844]">
                          {item.product.presentation} · x{item.quantity}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-sm tabular-nums text-[#1B1C1B]">
                      {formatCOP(item.lineSubtotalCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Delivery & Masked Payment Method Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <section
                aria-labelledby="summary-delivery-card"
                className="min-w-0 rounded-[4px] border border-[#C2C8C2] bg-[#FAF9F7] p-4"
              >
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                  <MapPin
                    className="size-3.5 shrink-0 text-[#192F23]"
                    aria-hidden="true"
                  />
                  <h4 id="summary-delivery-card">Entrega a domicilio</h4>
                </div>
                <div className="space-y-1 text-sm leading-[1.5] text-[#1B1C1B]">
                  <p className="font-semibold break-words">
                    {customer.fullName}
                  </p>
                  <p className="break-words">{delivery.address}</p>
                  <p className="break-words text-[#424844]">
                    {delivery.city}, {delivery.department}
                  </p>
                  {delivery.postalCode?.trim() && (
                    <p className="font-mono text-xs text-[#424844]">
                      CP {delivery.postalCode.trim()}
                    </p>
                  )}
                  <p className="pt-1 text-xs text-[#424844]">{customer.phone}</p>
                  <p className="break-all text-xs text-[#424844]">
                    {customer.email}
                  </p>
                </div>
              </section>

              <section
                aria-labelledby="summary-payment-card"
                className="min-w-0 rounded-[4px] border border-[#C2C8C2] bg-[#FAF9F7] p-4"
              >
                <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                  <CreditCard
                    className="size-3.5 shrink-0 text-[#192F23]"
                    aria-hidden="true"
                  />
                  <h4 id="summary-payment-card">Método de pago</h4>
                </div>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardBrandBadge brand={maskedCard?.brand ?? null} />
                    <span className="font-mono text-sm tabular-nums text-[#1B1C1B]">
                      •••• {maskedCard?.last4 ?? '••••'}
                    </span>
                  </div>
                  <p className="text-xs leading-[1.4] text-[#424844]">
                    {installmentsLabel} · Tarjeta de crédito
                  </p>
                </div>
              </section>
            </div>
          </div>

          {/* Right 5 columns — Payment Breakdown & Actions */}
          <aside
            aria-label="Desglose del pago"
            className="rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-4 sm:p-6 lg:col-span-5"
          >
            <h4 className="font-serif text-xl font-semibold leading-[1.2] text-[#1B1C1B]">
              Desglose del pago
            </h4>

            <dl className="mt-5 space-y-3 text-sm text-[#1B1C1B]">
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
                    pricing.shippingCents === 0
                      ? 'font-semibold text-[#192F23]'
                      : 'font-mono tabular-nums'
                  }
                >
                  {shippingLabel}
                </dd>
              </div>
            </dl>

            <Separator className="my-4 bg-[#C2C8C2]" />

            <div className="flex items-baseline justify-between gap-4">
              <div>
                <p className="text-base font-semibold text-[#1B1C1B]">Total</p>
                <p className="text-xs text-[#424844]">IVA incluido</p>
              </div>
              <p className="font-mono text-lg font-semibold tabular-nums text-[#1B1C1B]">
                {formattedTotal}
              </p>
            </div>

            <div className="mt-6 space-y-3">
              <Button
                type="button"
                size="lg"
                disabled={isSubmitting}
                onClick={onConfirmPay}
                className="min-h-[48px] w-full gap-2 bg-[#192F23] text-base font-semibold text-white hover:bg-[#2F4538]"
              >
                <Lock className="size-4 shrink-0" aria-hidden="true" />
                <span>Confirmar y pagar {formattedTotal}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={onEditDetails}
                className="min-h-[44px] w-full"
              >
                Editar datos
              </Button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
