import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  PackageCheck,
  ShieldAlert,
} from 'lucide-react';
import type { CheckoutResultDto } from '@raiz-viva/shared';
import { CardBrandBadge } from '@/components/checkout/CardBrandBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import type { CardBrand } from '@/lib/card-validation';
import { formatCOP } from '@/lib/format-currency';

export type CheckoutOutcomeViewState =
  | { kind: 'processing' }
  | {
      kind: 'approved';
      result: CheckoutResultDto;
      maskedCard: { brand: CardBrand; last4: string } | null;
    }
  | {
      kind: 'pending';
      result: CheckoutResultDto | null;
      transactionId: string;
      isChecking: boolean;
    }
  | {
      kind: 'failed';
      status: 'DECLINED' | 'VOIDED' | 'ERROR';
      message: string;
      reference?: string | null;
      canRetrySameAttempt?: boolean;
    }
  | { kind: 'insufficient_stock'; message?: string }
  | { kind: 'compensation_pending'; reference: string };

export interface CheckoutStepResultProps {
  state: CheckoutOutcomeViewState;
  onBackToCatalog: () => void;
  onVerifyStatus: () => void;
  onKeepShopping: () => void;
  onTryAnotherCard: () => void;
  onRetrySameAttempt: () => void;
  onBackToCart: () => void;
  onReviewCart: () => void;
}

export function CheckoutStepResult({
  state,
  onBackToCatalog,
  onVerifyStatus,
  onKeepShopping,
  onTryAnotherCard,
  onRetrySameAttempt,
  onBackToCart,
  onReviewCart,
}: CheckoutStepResultProps) {
  return (
    <div
      data-slot="checkout-step-result"
      role="status"
      aria-live="polite"
      className="px-4 py-2 sm:px-6"
    >
      <div className="mx-auto my-6 max-w-2xl rounded-[4px] border border-[#C2C8C2] bg-white p-4 sm:my-10 sm:p-8">
        {state.kind === 'processing' && (
          <div className="flex flex-col items-center py-8 text-center sm:py-12">
            <Loader2
              className="size-10 animate-spin text-[#192F23]"
              aria-hidden="true"
            />
            <h2 className="mt-6 font-serif text-[28px] font-semibold leading-[1.15] text-[#1B1C1B] sm:text-[36px]">
              Procesando tu pago...
            </h2>
            <p className="mt-3 max-w-md text-base leading-[1.5] text-[#424844]">
              Estamos verificando tu tarjeta y confirmando tu pedido. No cierres
              esta ventana.
            </p>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
              Espera un momento mientras confirmamos tu pago.
            </p>
          </div>
        )}

        {state.kind === 'approved' && (
          <ApprovedReceiptView
            result={state.result}
            maskedCard={state.maskedCard}
            onBackToCatalog={onBackToCatalog}
          />
        )}

        {state.kind === 'pending' && (
          <div className="space-y-6">
            <div className="flex flex-col items-center text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[#FFECED] text-[#3D2325]">
                <Clock className="size-6" aria-hidden="true" />
              </div>
              <Badge className="rounded-[2px] border border-[#C2C8C2] bg-[#FFECED] px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.06em] text-[#3D2325] hover:bg-[#FFECED]">
                En verificación
              </Badge>
              <h2 className="mt-4 font-serif text-[28px] font-semibold leading-[1.15] text-[#1B1C1B] sm:text-[36px]">
                Tu pago está siendo verificado
              </h2>
              <p className="mt-2 max-w-lg text-base leading-[1.5] text-[#424844]">
                Tu entidad bancaria aún está confirmando esta transacción. No
                realizaremos ningún cobro duplicado mientras completamos la
                verificación.
              </p>
            </div>

            <div className="rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                Referencia del pedido
              </p>
              <p className="mt-1 break-all font-mono text-sm tabular-nums text-[#1B1C1B]">
                {state.result?.reference ?? state.transactionId}
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <Button
                type="button"
                size="lg"
                disabled={state.isChecking}
                onClick={onVerifyStatus}
                className="min-h-[48px] w-full gap-2 bg-[#192F23] text-base font-semibold text-white hover:bg-[#2F4538]"
              >
                {state.isChecking && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>Verificar estado</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onKeepShopping}
                className="min-h-[44px] w-full"
              >
                Seguir comprando
              </Button>
            </div>
          </div>
        )}

        {state.kind === 'failed' && (
          <div className="space-y-6">
            <div className="flex flex-col items-center text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[#FFDAD6] text-[#BA1A1A]">
                <AlertCircle className="size-6" aria-hidden="true" />
              </div>
              <Badge className="rounded-[2px] border border-[#BA1A1A]/30 bg-[#FFDAD6] px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.06em] text-[#93000A] hover:bg-[#FFDAD6]">
                Pago no aprobado
              </Badge>
              <h2 className="mt-4 font-serif text-[28px] font-semibold leading-[1.15] text-[#1B1C1B] sm:text-[36px]">
                Pago no aprobado
              </h2>
              <p className="mt-2 max-w-lg text-base leading-[1.5] text-[#424844]">
                {state.message.trim().length > 0
                  ? state.message
                  : 'No pudimos aprobar tu pago.'}{' '}
                Tu carrito y datos de envío siguen guardados.
              </p>
            </div>

            {state.reference && (
              <div className="rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                  Referencia del intento
                </p>
                <p className="mt-1 break-all font-mono text-sm tabular-nums text-[#1B1C1B]">
                  {state.reference}
                </p>
              </div>
            )}

            <div className="flex flex-col gap-3">
              {state.canRetrySameAttempt ? (
                <>
                  <Button
                    type="button"
                    size="lg"
                    onClick={onRetrySameAttempt}
                    className="min-h-[48px] w-full bg-[#192F23] text-base font-semibold text-white hover:bg-[#2F4538]"
                  >
                    Reintentar envío
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onTryAnotherCard}
                    className="min-h-[44px] w-full"
                  >
                    Intentar con otra tarjeta
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={onBackToCart}
                    className="min-h-[44px] w-full text-[#424844]"
                  >
                    Volver al carrito
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    size="lg"
                    onClick={onTryAnotherCard}
                    className="min-h-[48px] w-full bg-[#192F23] text-base font-semibold text-white hover:bg-[#2F4538]"
                  >
                    Intentar con otra tarjeta
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onBackToCart}
                    className="min-h-[44px] w-full"
                  >
                    Volver al carrito
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {state.kind === 'insufficient_stock' && (
          <div className="space-y-6">
            <div className="rounded-[4px] border border-[#BA1A1A]/30 bg-[#FFDAD6] p-4 sm:p-6">
              <div className="flex flex-col items-center text-center">
                <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-white/80 text-[#BA1A1A]">
                  <PackageCheck className="size-6" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-[28px] font-semibold leading-[1.15] text-[#93000A] sm:text-[36px]">
                  Inventario actualizado
                </h2>
                <p className="mt-2 max-w-lg text-base leading-[1.5] text-[#93000A]">
                  Uno o más productos ya no cuentan con el inventario
                  solicitado. Actualizamos tu carrito con las unidades
                  disponibles.
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="lg"
              onClick={onReviewCart}
              className="min-h-[48px] w-full bg-[#192F23] text-base font-semibold text-white hover:bg-[#2F4538]"
            >
              Revisar mi carrito
            </Button>
          </div>
        )}

        {state.kind === 'compensation_pending' && (
          <div className="space-y-6">
            <div className="rounded-[4px] border border-[#C2C8C2] bg-[#FFECED] p-4 sm:p-6">
              <div className="flex flex-col items-center text-center">
                <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-white/80 text-[#3D2325]">
                  <ShieldAlert className="size-6" aria-hidden="true" />
                </div>
                <Badge className="rounded-[2px] border border-[#C2C8C2] bg-white px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.06em] text-[#3D2325] hover:bg-white">
                  Conciliación en curso
                </Badge>
                <h2 className="mt-4 font-serif text-[28px] font-semibold leading-[1.15] text-[#3D2325] sm:text-[36px]">
                  Pago recibido — Reembolso en proceso
                </h2>
                <p className="mt-2 max-w-lg text-base leading-[1.5] text-[#3D2325]">
                  Recibimos tu pago justo cuando se agotó la última unidad
                  disponible. Nuestro equipo ya gestiona la conciliación y
                  reembolso con la referencia {state.reference}. No realices un
                  nuevo cobro.
                </p>
              </div>
            </div>

            <div className="rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                Referencia del pedido
              </p>
              <p className="mt-1 break-all font-mono text-sm tabular-nums text-[#1B1C1B]">
                {state.reference}
              </p>
            </div>

            <Button
              type="button"
              size="lg"
              onClick={onBackToCatalog}
              className="min-h-[48px] w-full bg-[#192F23] text-base font-semibold text-white hover:bg-[#2F4538]"
            >
              Volver al catálogo
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

interface ApprovedReceiptViewProps {
  result: CheckoutResultDto;
  maskedCard: { brand: CardBrand; last4: string } | null;
  onBackToCatalog: () => void;
}

function ApprovedReceiptView({
  result,
  maskedCard,
  onBackToCatalog,
}: ApprovedReceiptViewProps) {
  const shippingLabel =
    result.shippingFeeCents === 0
      ? 'Gratis'
      : formatCOP(result.shippingFeeCents);

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center text-center">
        <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[#DBE5DC] text-[#192F23]">
          <CheckCircle2 className="size-6" aria-hidden="true" />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Badge className="rounded-[2px] border border-[#192F23]/20 bg-[#DBE5DC] px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.06em] text-[#151D18] hover:bg-[#DBE5DC]">
            Confirmado
          </Badge>
          {maskedCard && (
            <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#C2C8C2] bg-[#F5F3F1] px-2.5 py-0.5 text-xs text-[#1B1C1B]">
              <CardBrandBadge brand={maskedCard.brand} />
              <span className="font-mono tabular-nums">
                •••• {maskedCard.last4}
              </span>
            </span>
          )}
        </div>

        <h2 className="mt-4 font-serif text-[28px] font-semibold leading-[1.15] text-[#1B1C1B] sm:text-[36px]">
          ¡Gracias por tu pedido!
        </h2>
        <p className="mt-2 max-w-lg break-words text-base leading-[1.5] text-[#424844]">
          Hemos recibido tu compra y enviado el comprobante a{' '}
          <span className="break-all font-semibold text-[#1B1C1B]">
            {result.customer.email}
          </span>
          .
        </p>
      </div>

      {/* 2-Column Metadata Strip */}
      <div className="grid grid-cols-1 gap-4 rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-4 sm:grid-cols-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
            Referencia del pedido
          </p>
          <p className="mt-1 break-all font-mono text-sm tabular-nums text-[#1B1C1B]">
            {result.reference}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
            ID de transacción
          </p>
          <p className="mt-1 break-all font-mono text-sm tabular-nums text-[#1B1C1B]">
            {result.gatewayTransactionId ?? result.transactionId}
          </p>
        </div>
      </div>

      {/* Authoritative Receipt Breakdown */}
      <section aria-labelledby="receipt-breakdown-heading" className="space-y-4">
        <h3
          id="receipt-breakdown-heading"
          className="font-serif text-2xl font-semibold leading-[1.2] text-[#1B1C1B]"
        >
          Detalle del comprobante
        </h3>

        <ul className="divide-y divide-[#C2C8C2] rounded-[4px] border border-[#C2C8C2] bg-white px-4">
          {result.items.map((item) => (
            <li
              key={item.productId}
              className="flex items-start justify-between gap-3 py-3 text-sm"
            >
              <div className="min-w-0">
                <p className="break-words font-semibold text-[#1B1C1B]">
                  {item.productName}
                </p>
                <p className="mt-0.5 text-xs text-[#424844]">x{item.quantity}</p>
              </div>
              <span className="shrink-0 font-mono tabular-nums text-[#1B1C1B]">
                {formatCOP(item.lineTotalCents)}
              </span>
            </li>
          ))}
        </ul>

        <dl className="space-y-2.5 text-sm text-[#1B1C1B]">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-[#424844]">Subtotal</dt>
            <dd className="font-mono tabular-nums">
              {formatCOP(result.subtotalCents)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-[#424844]">Tarifa base</dt>
            <dd className="font-mono tabular-nums">
              {formatCOP(result.baseFeeCents)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-[#424844]">Envío ecológico</dt>
            <dd
              className={
                result.shippingFeeCents === 0
                  ? 'font-semibold text-[#192F23]'
                  : 'font-mono tabular-nums'
              }
            >
              {shippingLabel}
            </dd>
          </div>
        </dl>

        <Separator className="bg-[#C2C8C2]" />

        <div className="flex items-baseline justify-between gap-4">
          <p className="text-base font-semibold text-[#1B1C1B]">
            Total pagado (IVA incluido)
          </p>
          <p className="font-mono text-lg font-semibold tabular-nums text-[#1B1C1B]">
            {formatCOP(result.totalAmountCents)}
          </p>
        </div>
      </section>

      {/* Delivery Summary */}
      <section
        aria-labelledby="receipt-delivery-heading"
        className="rounded-[4px] border border-[#C2C8C2] bg-[#FAF9F7] p-4"
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
            <MapPin
              className="size-3.5 shrink-0 text-[#192F23]"
              aria-hidden="true"
            />
            <h3 id="receipt-delivery-heading">Dirección de entrega</h3>
          </div>
          <Badge className="rounded-[2px] border border-[#192F23]/20 bg-[#DBE5DC] px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#151D18] hover:bg-[#DBE5DC]">
            Confirmada
          </Badge>
        </div>

        <div className="space-y-1 text-sm leading-[1.5] text-[#1B1C1B]">
          <p className="break-words font-semibold">{result.customer.fullName}</p>
          <p className="break-words">{result.delivery.address}</p>
          <p className="break-words text-[#424844]">
            {result.delivery.city}, {result.delivery.department}
          </p>
          {result.delivery.postalCode && (
            <p className="font-mono text-xs text-[#424844]">
              CP {result.delivery.postalCode}
            </p>
          )}
          <p className="pt-0.5 text-xs text-[#424844]">
            {result.customer.phone}
          </p>
        </div>
      </section>

      <Button
        type="button"
        size="lg"
        onClick={onBackToCatalog}
        className="min-h-[48px] w-full bg-[#192F23] text-base font-semibold text-white hover:bg-[#2F4538]"
      >
        Volver al catálogo
      </Button>
    </div>
  );
}
