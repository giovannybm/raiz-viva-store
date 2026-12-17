import { CheckCircle2, Truck } from 'lucide-react';
import { FREE_SHIPPING_THRESHOLD_CENTS } from '@raiz-viva/shared';
import { formatCOP } from '@/lib/format-currency';

export interface FreeShippingBannerProps {
  subtotalCents: number;
  remainingForFreeShippingCents: number;
  qualifiesForFreeShipping: boolean;
}

export function FreeShippingBanner({
  subtotalCents,
  remainingForFreeShippingCents,
  qualifiesForFreeShipping,
}: FreeShippingBannerProps) {
  const progressPercent = qualifiesForFreeShipping
    ? 100
    : Math.min(
        100,
        Math.max(
          0,
          Math.round((subtotalCents / FREE_SHIPPING_THRESHOLD_CENTS) * 100),
        ),
      );

  return (
    <div
      className="rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        {qualifiesForFreeShipping ? (
          <CheckCircle2
            className="mt-0.5 size-5 shrink-0 text-[#192F23]"
            aria-hidden="true"
          />
        ) : (
          <Truck
            className="mt-0.5 size-5 shrink-0 text-[#192F23]"
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm font-medium leading-[1.4] text-[#1B1C1B]">
            {qualifiesForFreeShipping
              ? '¡Tienes envío ecológico gratis en este pedido!'
              : `Te faltan ${formatCOP(remainingForFreeShippingCents)} para obtener envío ecológico gratis`}
          </p>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[#DBE5DC]"
            role="progressbar"
            aria-label="Progreso para envío ecológico gratis"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
          >
            <div
              className="h-full rounded-full bg-[#2F4538] transition-all duration-150 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
