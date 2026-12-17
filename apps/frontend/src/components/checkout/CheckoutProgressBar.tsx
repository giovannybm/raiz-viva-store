import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CheckoutProgressBarProps {
  currentStep: 1 | 2 | 3;
}

const STEPS: ReadonlyArray<{
  id: 1 | 2 | 3;
  desktopLabel: string;
  mobileLabel: string;
}> = [
  { id: 1, desktopLabel: 'Entrega y tarjeta', mobileLabel: 'Entrega' },
  { id: 2, desktopLabel: 'Resumen', mobileLabel: 'Resumen' },
  { id: 3, desktopLabel: 'Resultado', mobileLabel: 'Resultado' },
];

function CheckoutProgressBar({ currentStep }: CheckoutProgressBarProps) {
  return (
    <nav
      aria-label="Progreso del pago"
      data-slot="checkout-progress-bar"
      className="w-full min-w-0 border-b border-[#C2C8C2] bg-[#F5F3F1] px-4 py-3"
    >
      <ol className="mx-auto flex max-w-2xl min-w-0 items-center justify-between gap-2 sm:gap-4">
        {STEPS.map((step, index) => {
          const isCompleted = step.id < currentStep;
          const isActive = step.id === currentStep;
          const isLast = index === STEPS.length - 1;

          return (
            <li
              key={step.id}
              aria-current={isActive ? 'step' : undefined}
              className={cn(
                'flex min-w-0 items-center gap-1.5 sm:gap-2',
                !isLast && 'flex-1',
              )}
            >
              <span
                className={cn(
                  'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                  isCompleted || isActive
                    ? 'bg-[#192F23] text-white'
                    : 'border border-[#C2C8C2] bg-white text-[#424844]',
                )}
                aria-hidden="true"
              >
                {isCompleted ? (
                  <Check className="size-3.5" strokeWidth={2.5} />
                ) : (
                  step.id
                )}
              </span>

              <span
                className={cn(
                  'min-w-0 truncate text-xs uppercase tracking-[0.06em] leading-[1.4]',
                  isActive
                    ? 'font-semibold text-[#1B1C1B]'
                    : isCompleted
                      ? 'font-semibold text-[#192F23]'
                      : 'font-normal text-[#424844]',
                )}
              >
                <span className="sm:hidden">{step.mobileLabel}</span>
                <span className="hidden sm:inline">{step.desktopLabel}</span>
              </span>

              {!isLast && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-px min-w-2 flex-1 transition-colors',
                    isCompleted ? 'bg-[#192F23]' : 'bg-[#C2C8C2]',
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export { CheckoutProgressBar };
