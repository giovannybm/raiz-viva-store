import { viteEnv } from '@/lib/vite-env';
import { FlaskConical } from 'lucide-react';
import { toast } from 'sonner';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';

export interface SandboxCardPreset {
  label: string;
  number: string;
  cardHolder: string;
  expiry: string;
  cvc: string;
  outcome: 'APPROVED' | 'DECLINED';
}

export interface SandboxCardHelperProps {
  onSelectCard: (preset: SandboxCardPreset) => void;
  paymentEnv?: string;
}

function getFutureExpiry(): string {
  const futureYear = (new Date().getFullYear() + 3) % 100;
  return `12/${String(futureYear).padStart(2, '0')}`;
}

function SandboxCardHelper({
  onSelectCard,
  paymentEnv,
}: SandboxCardHelperProps) {
  const resolvedEnv = paymentEnv ?? viteEnv.VITE_PAYMENT_ENV;

  if (resolvedEnv !== 'sandbox') {
    return null;
  }

  const futureExpiry = getFutureExpiry();

  const presets: SandboxCardPreset[] = [
    {
      label: 'Aprobada •••• 4242',
      number: '4242 4242 4242 4242',
      cardHolder: 'MARIA CAMILA ROJAS',
      expiry: futureExpiry,
      cvc: '123',
      outcome: 'APPROVED',
    },
    {
      label: 'Rechazada •••• 4111',
      number: '4111 1111 1111 1111',
      cardHolder: 'MARIA CAMILA ROJAS',
      expiry: futureExpiry,
      cvc: '123',
      outcome: 'DECLINED',
    },
  ];

  const handleSelect = (preset: SandboxCardPreset) => {
    onSelectCard(preset);
    toast.info('Datos de tarjeta de prueba completados');
  };

  return (
    <Accordion
      type="single"
      collapsible
      data-slot="sandbox-card-helper"
      className="rounded-2xl border border-primary/20 bg-surface-panel px-4 shadow-sm"
    >
      <AccordionItem value="sandbox-cards" className="border-b-0">
        <AccordionTrigger className="px-0 hover:bg-transparent">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#1B1C1B]">
            <FlaskConical
              className="size-4 shrink-0 text-[#192F23]"
              aria-hidden="true"
            />
            <span>Tarjetas de prueba (Sandbox)</span>
            <span className="hidden font-normal normal-case tracking-normal text-[#424844] sm:inline">· Autocompletar tarjeta</span>
          </span>
        </AccordionTrigger>
        <AccordionContent className="bg-transparent px-0 pb-4 pt-1">
          <p className="mb-3 text-xs leading-[1.4] text-[#424844]">
            Usa una tarjeta de prueba para simular una compra aprobada o
            rechazada en el entorno de pruebas.
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {presets.map((preset) => (
              <Button
                key={preset.outcome}
                type="button"
                variant="outline"
                onClick={() => handleSelect(preset)}
                className="min-h-[44px] w-full justify-center font-mono text-xs tabular-nums"
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

export { SandboxCardHelper };
