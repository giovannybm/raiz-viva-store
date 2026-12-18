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
      className="w-full min-w-0 border-b bg-surface-panel px-4 py-3"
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
                  isActive
                    ? 'bg-primary text-primary-foreground'
                    : isCompleted
                      ? 'bg-secondary text-primary'
                      : 'border border-input bg-card text-muted-foreground',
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
                  'min-w-0 text-xs leading-snug sm:text-sm',
                  isActive || isCompleted ? 'font-semibold text-primary' : 'text-muted-foreground',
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
                    isCompleted ? 'bg-primary' : 'bg-border',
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
