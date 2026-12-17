import { Leaf, ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-[#C2C8C2] bg-[#F5F3F1] text-[#424844]">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[#192F23]">
            <Leaf className="size-4 shrink-0" aria-hidden="true" />
            <span className="font-serif text-xl font-semibold">Raíz Viva</span>
          </div>
          <p className="max-w-md text-sm leading-[1.5] text-[#424844]">
            Tienda naturista de fórmulas botánicas, adaptógenos e infusiones seleccionadas con trazabilidad por lote.
          </p>
        </div>

        <div className="flex flex-col gap-2 text-xs lg:items-end">
          <div className="inline-flex items-center gap-2 font-semibold text-[#1B1C1B]">
            <ShieldCheck className="size-4 shrink-0 text-[#192F23]" aria-hidden="true" />
            <span>Pago seguro con tarjeta Visa o Mastercard · Cifrado SSL</span>
          </div>
          <p className="text-[#424844]">
            Precios en pesos colombianos (COP) · IVA incluido
          </p>
        </div>
      </div>
    </footer>
  );
}
