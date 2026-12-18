import { Leaf, ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t bg-card text-muted-foreground">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 text-primary">
            <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
              <Leaf className="size-4" aria-hidden="true" />
            </span>
            <span className="font-display text-xl">raíz viva</span>
          </div>
          <p className="max-w-md text-sm leading-relaxed">
            Tienda naturista de fórmulas botánicas, adaptógenos e infusiones seleccionadas con trazabilidad por lote.
          </p>
        </div>

        <div className="flex flex-col gap-2 text-xs lg:items-end">
          <div className="inline-flex items-center gap-2 font-semibold text-foreground">
            <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>Pago seguro con tarjeta Visa o Mastercard · Cifrado SSL</span>
          </div>
          <p>
            Precios en pesos colombianos (COP) · IVA incluido
          </p>
        </div>
      </div>
    </footer>
  );
}
