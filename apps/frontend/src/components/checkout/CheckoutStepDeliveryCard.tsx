import * as React from 'react';
import { AlertCircle, Lock, RefreshCw } from 'lucide-react';
import {
  customerInputSchema,
  deliveryInputSchema,
  type AcceptanceTokensDto,
  type CustomerInputDto,
  type DeliveryInputDto,
} from '@raiz-viva/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { CardBrandBadge } from '@/components/checkout/CardBrandBadge';
import {
  SandboxCardHelper,
  type SandboxCardPreset,
} from '@/components/checkout/SandboxCardHelper';
import {
  detectCardBrand,
  formatCardNumber,
  formatExpiryInput,
  stripCardDigits,
  validateCardForm,
  type CardBrand,
  type EphemeralCardFormState,
} from '@/lib/card-validation';
import { COLOMBIA_DEPARTMENTS } from '@/lib/colombia-departments';
import { formatCOP } from '@/lib/format-currency';
import type {
  CartPricingSummary,
  HydratedCartItem,
} from '@/store/slices/cart.slice';

export interface CheckoutStepDeliveryCardProps {
  customer: CustomerInputDto;
  delivery: DeliveryInputDto;
  installments: number;
  onCustomerChange: (patch: Partial<CustomerInputDto>) => void;
  onDeliveryChange: (patch: Partial<DeliveryInputDto>) => void;
  onInstallmentsChange: (installments: number) => void;
  card: EphemeralCardFormState;
  onCardChange: (patch: Partial<EphemeralCardFormState>) => void;
  acceptanceState: {
    status: 'idle' | 'loading' | 'succeeded' | 'failed';
    tokens: AcceptanceTokensDto | null;
    error: string | null;
  };
  onRetryAcceptance: () => void;
  acceptedTerms: boolean;
  acceptedPersonalData: boolean;
  onAcceptedTermsChange: (checked: boolean) => void;
  onAcceptedPersonalDataChange: (checked: boolean) => void;
  items: HydratedCartItem[];
  pricing: CartPricingSummary;
  onContinue: (masked: { brand: CardBrand; last4: string }) => void;
  paymentEnv?: string;
}

type Step1FieldKey =
  | 'fullName'
  | 'email'
  | 'phone'
  | 'address'
  | 'city'
  | 'department'
  | 'postalCode'
  | 'notes'
  | 'cardNumber'
  | 'cardHolder'
  | 'cardExpiry'
  | 'cardCvc'
  | 'installments'
  | 'legal';

type Step1Errors = Partial<Record<Step1FieldKey, string>>;

const FIELD_ORDER: Step1FieldKey[] = [
  'fullName',
  'email',
  'phone',
  'address',
  'city',
  'department',
  'postalCode',
  'notes',
  'cardNumber',
  'cardHolder',
  'cardExpiry',
  'cardCvc',
  'installments',
  'legal',
];

const FIELD_ELEMENT_IDS: Record<Step1FieldKey, string> = {
  fullName: 'checkout-fullName',
  email: 'checkout-email',
  phone: 'checkout-phone',
  address: 'checkout-address',
  city: 'checkout-city',
  department: 'checkout-department',
  postalCode: 'checkout-postalCode',
  notes: 'checkout-notes',
  cardNumber: 'checkout-card-number',
  cardHolder: 'checkout-card-holder',
  cardExpiry: 'checkout-card-expiry',
  cardCvc: 'checkout-card-cvc',
  installments: 'checkout-installments',
  legal: 'checkout-accept-terms',
};

const CUSTOMER_ERROR_MESSAGES: Record<keyof CustomerInputDto, string> = {
  fullName: 'Ingresa tu nombre completo (mínimo 2 caracteres).',
  email: 'Ingresa un correo electrónico válido.',
  phone: 'Ingresa un número de teléfono válido (mínimo 7 dígitos).',
};

const DELIVERY_ERROR_MESSAGES: Record<keyof DeliveryInputDto, string> = {
  address: 'Ingresa una dirección de entrega válida (mínimo 5 caracteres).',
  city: 'Ingresa la ciudad de entrega.',
  department: 'Selecciona un departamento de Colombia.',
  postalCode: 'El código postal no puede superar 20 caracteres.',
  notes: 'Las notas de entrega no pueden superar 300 caracteres.',
};

const INSTALLMENT_OPTIONS = Array.from({ length: 12 }, (_, idx) => idx + 1);

function sanitizeExternalHttpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function CheckoutStepDeliveryCard({
  customer,
  delivery,
  installments,
  onCustomerChange,
  onDeliveryChange,
  onInstallmentsChange,
  card,
  onCardChange,
  acceptanceState,
  onRetryAcceptance,
  acceptedTerms,
  acceptedPersonalData,
  onAcceptedTermsChange,
  onAcceptedPersonalDataChange,
  items,
  pricing,
  onContinue,
  paymentEnv,
}: CheckoutStepDeliveryCardProps) {
  const [errors, setErrors] = React.useState<Step1Errors>({});

  const detectedBrand = detectCardBrand(card.number);
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

  const clearFieldError = (field: Step1FieldKey) => {
    setErrors((prev) => {
      if (!prev[field]) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSandboxSelect = (preset: SandboxCardPreset) => {
    onCardChange({
      number: formatCardNumber(preset.number),
      cardHolder: preset.cardHolder,
      expiry: preset.expiry,
      cvc: preset.cvc,
    });
    setErrors((prev) => {
      const next = { ...prev };
      delete next.cardNumber;
      delete next.cardHolder;
      delete next.cardExpiry;
      delete next.cardCvc;
      return next;
    });
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors: Step1Errors = {};

    const customerParsed = customerInputSchema.safeParse(customer);
    if (!customerParsed.success) {
      for (const issue of customerParsed.error.issues) {
        const key = issue.path[0] as keyof CustomerInputDto | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = CUSTOMER_ERROR_MESSAGES[key];
        }
      }
    }

    const deliveryParsed = deliveryInputSchema.safeParse({
      address: delivery.address,
      city: delivery.city,
      department: delivery.department,
      postalCode: delivery.postalCode?.trim() || undefined,
      notes: delivery.notes?.trim() || undefined,
    });
    if (!deliveryParsed.success) {
      for (const issue of deliveryParsed.error.issues) {
        const key = issue.path[0] as keyof DeliveryInputDto | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = DELIVERY_ERROR_MESSAGES[key];
        }
      }
    }

    const cardValidation = validateCardForm(card, installments);
    if (!cardValidation.valid) {
      if (cardValidation.errors.number) {
        nextErrors.cardNumber = cardValidation.errors.number;
      }
      if (cardValidation.errors.cardHolder) {
        nextErrors.cardHolder = cardValidation.errors.cardHolder;
      }
      if (cardValidation.errors.expiry) {
        nextErrors.cardExpiry = cardValidation.errors.expiry;
      }
      if (cardValidation.errors.cvc) {
        nextErrors.cardCvc = cardValidation.errors.cvc;
      }
      if (cardValidation.errors.installments) {
        nextErrors.installments = cardValidation.errors.installments;
      }
    }

    const legalReady =
      acceptanceState.status === 'succeeded' &&
      acceptanceState.tokens !== null &&
      acceptedTerms &&
      acceptedPersonalData;

    if (!legalReady) {
      nextErrors.legal =
        'Debes aceptar los términos y la autorización de datos para continuar.';
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstInvalidKey = FIELD_ORDER.find((key) => Boolean(nextErrors[key]));
      if (firstInvalidKey) {
        const targetEl = document.getElementById(
          FIELD_ELEMENT_IDS[firstInvalidKey],
        );
        if (targetEl) {
          targetEl.focus();
          if (typeof targetEl.scrollIntoView === 'function') {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      }
      return;
    }

    const brand = detectCardBrand(card.number);
    const last4 = stripCardDigits(card.number).slice(-4);
    if (!brand || last4.length !== 4) {
      return;
    }

    onContinue({ brand, last4 });
  };

  const termsHref = acceptanceState.tokens
    ? sanitizeExternalHttpUrl(acceptanceState.tokens.acceptancePermalink)
    : '#';
  const personalDataHref = acceptanceState.tokens
    ? sanitizeExternalHttpUrl(
        acceptanceState.tokens.personalDataAuthPermalink,
      )
    : '#';

  const shippingLabel =
    pricing.shippingCents === 0 ? 'Gratis' : formatCOP(pricing.shippingCents);

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
          Compra como invitado · Sin registro
        </p>
        <h2 className="mt-1 font-serif text-[28px] font-semibold leading-[1.15] text-[#1B1C1B] sm:text-[36px]">
          Entrega y tarjeta
        </h2>
      </div>

      <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="min-w-0 space-y-6 lg:col-span-7"
        >
          {/* Section A — Customer & Delivery */}
          <section
            aria-labelledby="checkout-section-delivery"
            className="rounded-[4px] border border-[#C2C8C2] bg-white p-4 sm:p-6"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h3
                id="checkout-section-delivery"
                className="font-serif text-2xl font-semibold leading-[1.2] text-[#1B1C1B]"
              >
                Datos del cliente y envío
              </h3>
              <span className="inline-flex items-center rounded-[2px] border border-[#C2C8C2] bg-[#F5F3F1] px-2 py-0.5 font-mono text-xs uppercase text-[#424844]">
                COLOMBIA
              </span>
            </div>

            <div className="space-y-4">
              {/* Full Name */}
              <div className="space-y-1">
                <Label htmlFor="checkout-fullName">Nombre completo *</Label>
                <Input
                  id="checkout-fullName"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  placeholder="Ej. María Camila Rojas"
                  value={customer.fullName}
                  onChange={(e) => {
                    onCustomerChange({ fullName: e.target.value });
                    clearFieldError('fullName');
                  }}
                  aria-invalid={Boolean(errors.fullName)}
                  aria-describedby={
                    errors.fullName ? 'checkout-fullName-error' : undefined
                  }
                  className="min-h-[44px] text-base md:text-base"
                />
                {errors.fullName && (
                  <p
                    id="checkout-fullName-error"
                    role="alert"
                    className="text-xs font-semibold text-[#BA1A1A]"
                  >
                    {errors.fullName}
                  </p>
                )}
              </div>

              {/* Email + Phone */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="checkout-email">Correo electrónico *</Label>
                  <Input
                    id="checkout-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="maria@ejemplo.com"
                    value={customer.email}
                    onChange={(e) => {
                      onCustomerChange({ email: e.target.value });
                      clearFieldError('email');
                    }}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={
                      errors.email ? 'checkout-email-error' : undefined
                    }
                    className="min-h-[44px] text-base md:text-base"
                  />
                  {errors.email && (
                    <p
                      id="checkout-email-error"
                      role="alert"
                      className="text-xs font-semibold text-[#BA1A1A]"
                    >
                      {errors.email}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="checkout-phone">Teléfono *</Label>
                  <Input
                    id="checkout-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="300 123 4567"
                    value={customer.phone}
                    onChange={(e) => {
                      onCustomerChange({ phone: e.target.value });
                      clearFieldError('phone');
                    }}
                    aria-invalid={Boolean(errors.phone)}
                    aria-describedby={
                      errors.phone ? 'checkout-phone-error' : undefined
                    }
                    className="min-h-[44px] text-base md:text-base"
                  />
                  {errors.phone && (
                    <p
                      id="checkout-phone-error"
                      role="alert"
                      className="text-xs font-semibold text-[#BA1A1A]"
                    >
                      {errors.phone}
                    </p>
                  )}
                </div>
              </div>

              {/* Address */}
              <div className="space-y-1">
                <Label htmlFor="checkout-address">Dirección de entrega *</Label>
                <Input
                  id="checkout-address"
                  name="address"
                  type="text"
                  autoComplete="street-address"
                  placeholder="Calle 85 # 12-34, Apto 402"
                  value={delivery.address}
                  onChange={(e) => {
                    onDeliveryChange({ address: e.target.value });
                    clearFieldError('address');
                  }}
                  aria-invalid={Boolean(errors.address)}
                  aria-describedby={
                    errors.address ? 'checkout-address-error' : undefined
                  }
                  className="min-h-[44px] text-base md:text-base"
                />
                {errors.address && (
                  <p
                    id="checkout-address-error"
                    role="alert"
                    className="text-xs font-semibold text-[#BA1A1A]"
                  >
                    {errors.address}
                  </p>
                )}
              </div>

              {/* City + Department */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="checkout-city">Ciudad *</Label>
                  <Input
                    id="checkout-city"
                    name="city"
                    type="text"
                    autoComplete="address-level2"
                    placeholder="Bogotá"
                    value={delivery.city}
                    onChange={(e) => {
                      onDeliveryChange({ city: e.target.value });
                      clearFieldError('city');
                    }}
                    aria-invalid={Boolean(errors.city)}
                    aria-describedby={
                      errors.city ? 'checkout-city-error' : undefined
                    }
                    className="min-h-[44px] text-base md:text-base"
                  />
                  {errors.city && (
                    <p
                      id="checkout-city-error"
                      role="alert"
                      className="text-xs font-semibold text-[#BA1A1A]"
                    >
                      {errors.city}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="checkout-department">Departamento *</Label>
                  <Select
                    value={delivery.department || undefined}
                    onValueChange={(value) => {
                      onDeliveryChange({ department: value });
                      clearFieldError('department');
                    }}
                  >
                    <SelectTrigger
                      id="checkout-department"
                      aria-invalid={Boolean(errors.department)}
                      aria-describedby={
                        errors.department
                          ? 'checkout-department-error'
                          : undefined
                      }
                      className="min-h-[44px] text-base lg:min-h-[44px]"
                    >
                      <SelectValue placeholder="Selecciona departamento" />
                    </SelectTrigger>
                    <SelectContent>
                      {COLOMBIA_DEPARTMENTS.map((dept) => (
                        <SelectItem key={dept} value={dept}>
                          {dept}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.department && (
                    <p
                      id="checkout-department-error"
                      role="alert"
                      className="text-xs font-semibold text-[#BA1A1A]"
                    >
                      {errors.department}
                    </p>
                  )}
                </div>
              </div>

              {/* Postal Code + Delivery Notes */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="checkout-postalCode">
                    Código postal (opcional)
                  </Label>
                  <Input
                    id="checkout-postalCode"
                    name="postalCode"
                    type="text"
                    autoComplete="postal-code"
                    placeholder="110221"
                    value={delivery.postalCode ?? ''}
                    onChange={(e) => {
                      onDeliveryChange({ postalCode: e.target.value });
                      clearFieldError('postalCode');
                    }}
                    aria-invalid={Boolean(errors.postalCode)}
                    aria-describedby={
                      errors.postalCode
                        ? 'checkout-postalCode-error'
                        : undefined
                    }
                    className="min-h-[44px] text-base md:text-base"
                  />
                  {errors.postalCode && (
                    <p
                      id="checkout-postalCode-error"
                      role="alert"
                      className="text-xs font-semibold text-[#BA1A1A]"
                    >
                      {errors.postalCode}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="checkout-notes">
                    Notas de entrega (opcional)
                  </Label>
                  <Input
                    id="checkout-notes"
                    name="notes"
                    type="text"
                    placeholder="Portería, horario preferido..."
                    value={delivery.notes ?? ''}
                    onChange={(e) => {
                      onDeliveryChange({ notes: e.target.value });
                      clearFieldError('notes');
                    }}
                    aria-invalid={Boolean(errors.notes)}
                    aria-describedby={
                      errors.notes ? 'checkout-notes-error' : undefined
                    }
                    className="min-h-[44px] text-base md:text-base"
                  />
                  {errors.notes && (
                    <p
                      id="checkout-notes-error"
                      role="alert"
                      className="text-xs font-semibold text-[#BA1A1A]"
                    >
                      {errors.notes}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Section B — Credit Card (Ephemeral PCI-Isolated State Only) */}
          <section
            aria-labelledby="checkout-section-card"
            className="rounded-[4px] border border-[#C2C8C2] bg-white p-4 sm:p-6"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <h3
                id="checkout-section-card"
                className="font-serif text-2xl font-semibold leading-[1.2] text-[#1B1C1B]"
              >
                Pago con tarjeta de crédito
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#C2C8C2] bg-[#F5F3F1] px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                  <Lock className="size-3 text-[#192F23]" aria-hidden="true" />
                  Cifrado TLS
                </span>
                <span className="inline-flex items-center rounded-[2px] border border-[#C2C8C2] bg-[#F5F3F1] px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                  Solo tarjeta de crédito
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {/* Card Number with live VISA / MasterCard badge */}
              <div className="space-y-1">
                <Label htmlFor="checkout-card-number">
                  Número de tarjeta *
                </Label>
                <div className="relative">
                  <Input
                    id="checkout-card-number"
                    name="cardNumber"
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    placeholder="4242 4242 4242 4242"
                    value={card.number}
                    onChange={(e) => {
                      onCardChange({
                        number: formatCardNumber(e.target.value),
                      });
                      clearFieldError('cardNumber');
                    }}
                    aria-invalid={Boolean(errors.cardNumber)}
                    aria-describedby={
                      errors.cardNumber
                        ? 'checkout-card-number-error'
                        : undefined
                    }
                    className="min-h-[44px] pr-16 font-mono text-base tabular-nums md:text-base"
                  />
                  <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
                    <CardBrandBadge brand={detectedBrand} />
                  </div>
                </div>
                {errors.cardNumber && (
                  <p
                    id="checkout-card-number-error"
                    role="alert"
                    className="text-xs font-semibold text-[#BA1A1A]"
                  >
                    {errors.cardNumber}
                  </p>
                )}
              </div>

              {/* Cardholder Name */}
              <div className="space-y-1">
                <Label htmlFor="checkout-card-holder">
                  Nombre en la tarjeta *
                </Label>
                <Input
                  id="checkout-card-holder"
                  name="cardHolder"
                  type="text"
                  autoComplete="cc-name"
                  placeholder="MARIA CAMILA ROJAS"
                  value={card.cardHolder}
                  onChange={(e) => {
                    onCardChange({ cardHolder: e.target.value });
                    clearFieldError('cardHolder');
                  }}
                  aria-invalid={Boolean(errors.cardHolder)}
                  aria-describedby={
                    errors.cardHolder ? 'checkout-card-holder-error' : undefined
                  }
                  className="min-h-[44px] text-base md:text-base"
                />
                {errors.cardHolder && (
                  <p
                    id="checkout-card-holder-error"
                    role="alert"
                    className="text-xs font-semibold text-[#BA1A1A]"
                  >
                    {errors.cardHolder}
                  </p>
                )}
              </div>

              {/* Expiry + CVC */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="checkout-card-expiry">
                    Vencimiento (MM/AA) *
                  </Label>
                  <Input
                    id="checkout-card-expiry"
                    name="cardExpiry"
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-exp"
                    maxLength={5}
                    placeholder="12/29"
                    value={card.expiry}
                    onChange={(e) => {
                      onCardChange({
                        expiry: formatExpiryInput(e.target.value),
                      });
                      clearFieldError('cardExpiry');
                    }}
                    aria-invalid={Boolean(errors.cardExpiry)}
                    aria-describedby={
                      errors.cardExpiry
                        ? 'checkout-card-expiry-error'
                        : undefined
                    }
                    className="min-h-[44px] font-mono text-base tabular-nums md:text-base"
                  />
                  {errors.cardExpiry && (
                    <p
                      id="checkout-card-expiry-error"
                      role="alert"
                      className="text-xs font-semibold text-[#BA1A1A]"
                    >
                      {errors.cardExpiry}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="checkout-card-cvc">CVC *</Label>
                  <Input
                    id="checkout-card-cvc"
                    name="cardCvc"
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-csc"
                    maxLength={4}
                    placeholder="123"
                    value={card.cvc}
                    onChange={(e) => {
                      onCardChange({
                        cvc: stripCardDigits(e.target.value).slice(0, 4),
                      });
                      clearFieldError('cardCvc');
                    }}
                    aria-invalid={Boolean(errors.cardCvc)}
                    aria-describedby={
                      errors.cardCvc ? 'checkout-card-cvc-error' : undefined
                    }
                    className="min-h-[44px] font-mono text-base tabular-nums md:text-base"
                  />
                  {errors.cardCvc && (
                    <p
                      id="checkout-card-cvc-error"
                      role="alert"
                      className="text-xs font-semibold text-[#BA1A1A]"
                    >
                      {errors.cardCvc}
                    </p>
                  )}
                </div>
              </div>

              {/* Installments */}
              <div className="space-y-1">
                <Label htmlFor="checkout-installments">Cuotas</Label>
                <Select
                  value={String(installments)}
                  onValueChange={(value) => {
                    onInstallmentsChange(Number.parseInt(value, 10));
                    clearFieldError('installments');
                  }}
                >
                  <SelectTrigger
                    id="checkout-installments"
                    aria-invalid={Boolean(errors.installments)}
                    aria-describedby={
                      errors.installments
                        ? 'checkout-installments-error'
                        : undefined
                    }
                    className="min-h-[44px] text-base lg:min-h-[44px]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INSTALLMENT_OPTIONS.map((count) => (
                      <SelectItem key={count} value={String(count)}>
                        {count === 1
                          ? '1 cuota (sin financiación adicional)'
                          : `${count} cuotas`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.installments && (
                  <p
                    id="checkout-installments-error"
                    role="alert"
                    className="text-xs font-semibold text-[#BA1A1A]"
                  >
                    {errors.installments}
                  </p>
                )}
              </div>

              {/* Sandbox Helper Accordion (strictly gated on VITE_PAYMENT_ENV === 'sandbox') */}
              <SandboxCardHelper
                paymentEnv={paymentEnv}
                onSelectCard={handleSandboxSelect}
              />
            </div>
          </section>

          {/* Section C — Habeas Data Legal Acceptance */}
          <section
            aria-label="Aceptación de términos legales"
            className="rounded-[4px] border border-[#C2C8C2] bg-white p-4 sm:p-6"
          >
            {(acceptanceState.status === 'idle' ||
              acceptanceState.status === 'loading') && (
              <div
                aria-busy="true"
                aria-label="Cargando términos legales"
                className="space-y-3"
              >
                <div className="flex items-center gap-3">
                  <Skeleton className="size-5 shrink-0 rounded-[2px]" />
                  <Skeleton className="h-4 w-3/4 rounded-[2px]" />
                </div>
                <div className="flex items-center gap-3">
                  <Skeleton className="size-5 shrink-0 rounded-[2px]" />
                  <Skeleton className="h-4 w-4/5 rounded-[2px]" />
                </div>
              </div>
            )}

            {acceptanceState.status === 'failed' && (
              <div
                role="alert"
                className="rounded-[4px] border border-[#BA1A1A]/30 bg-[#FFDAD6] p-4 text-[#93000A]"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0 text-[#BA1A1A]"
                    aria-hidden="true"
                  />
                  <div className="space-y-3">
                    <p className="text-sm leading-[1.5]">
                      No pudimos cargar los términos legales en este momento.
                      Intenta nuevamente.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onRetryAcceptance}
                      className="min-h-[44px] gap-2 border-[#93000A]/30 bg-white text-[#93000A] hover:bg-[#FAF9F7]"
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                      Recargar términos
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {acceptanceState.status === 'succeeded' &&
              acceptanceState.tokens && (
                <div className="space-y-2">
                  <div className="flex min-h-[44px] items-center gap-3 py-1">
                    <Checkbox
                      id="checkout-accept-terms"
                      checked={acceptedTerms}
                      onCheckedChange={(checked) => {
                        onAcceptedTermsChange(checked === true);
                        clearFieldError('legal');
                      }}
                      aria-invalid={Boolean(errors.legal && !acceptedTerms)}
                      aria-describedby={
                        errors.legal ? 'checkout-legal-error' : undefined
                      }
                    />
                    <label
                      htmlFor="checkout-accept-terms"
                      className="cursor-pointer text-base leading-[1.5] text-[#1B1C1B]"
                    >
                      Acepto los{' '}
                      <a
                        href={termsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#192F23] underline underline-offset-4 hover:text-[#2F4538]"
                      >
                        Términos y Condiciones del comercio
                      </a>
                    </label>
                  </div>

                  <div className="flex min-h-[44px] items-center gap-3 py-1">
                    <Checkbox
                      id="checkout-accept-personal-data"
                      checked={acceptedPersonalData}
                      onCheckedChange={(checked) => {
                        onAcceptedPersonalDataChange(checked === true);
                        clearFieldError('legal');
                      }}
                      aria-invalid={Boolean(
                        errors.legal && !acceptedPersonalData,
                      )}
                      aria-describedby={
                        errors.legal ? 'checkout-legal-error' : undefined
                      }
                    />
                    <label
                      htmlFor="checkout-accept-personal-data"
                      className="cursor-pointer text-base leading-[1.5] text-[#1B1C1B]"
                    >
                      Autorizo el{' '}
                      <a
                        href={personalDataHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#192F23] underline underline-offset-4 hover:text-[#2F4538]"
                      >
                        tratamiento de mis datos personales (Habeas Data)
                      </a>
                    </label>
                  </div>
                </div>
              )}

            {errors.legal && (
              <p
                id="checkout-legal-error"
                role="alert"
                className="mt-2 text-xs font-semibold text-[#BA1A1A]"
              >
                {errors.legal}
              </p>
            )}
          </section>

          <Button
            type="submit"
            size="lg"
            className="min-h-[48px] w-full bg-[#192F23] text-base font-semibold text-white hover:bg-[#2F4538]"
          >
            Continuar al resumen
          </Button>
        </form>

        {/* Desktop Sticky Live Order Summary Aside */}
        <aside
          aria-label="Tu pedido"
          className="hidden rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-6 lg:sticky lg:top-6 lg:col-span-5 lg:block"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-serif text-2xl font-semibold leading-[1.2] text-[#1B1C1B]">
              Tu pedido
            </h3>
            <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
              {totalUnits === 1 ? '1 producto' : `${totalUnits} productos`}
            </span>
          </div>

          <ul className="mt-5 divide-y divide-[#C2C8C2]">
            {items.map((item) => (
              <li
                key={item.productId}
                className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <img
                    src={item.product.imageUrl}
                    alt={item.product.name}
                    className="h-14 w-12 shrink-0 rounded-[2px] border border-[#C2C8C2] object-cover"
                  />
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold leading-[1.35] text-[#1B1C1B]">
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

          <Separator className="my-5 bg-[#C2C8C2]" />

          <dl className="space-y-2.5 text-sm text-[#1B1C1B]">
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

          <Separator className="my-5 bg-[#C2C8C2]" />

          <div className="flex items-baseline justify-between gap-4">
            <div>
              <p className="text-base font-semibold text-[#1B1C1B]">Total</p>
              <p className="text-xs text-[#424844]">IVA incluido</p>
            </div>
            <p className="font-mono text-lg font-semibold tabular-nums text-[#1B1C1B]">
              {formatCOP(pricing.totalCents)}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
