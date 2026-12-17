import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ArrowLeft, ShoppingBag, X } from 'lucide-react';
import { CartItemRow } from '@/components/cart/CartItemRow';
import { CheckoutPlaceholderDialog } from '@/components/cart/CheckoutPlaceholderDialog';
import { FreeShippingBanner } from '@/components/cart/FreeShippingBanner';
import { OrderSummaryCard } from '@/components/cart/OrderSummaryCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  dismissAdjustmentNotices,
  selectCartAdjustmentNotices,
  selectCartCount,
  selectCartPricing,
  selectHydratedCartItems,
} from '@/store/slices/cart.slice';
import { selectCatalogStatus } from '@/store/slices/catalog.slice';

function CartItemsSkeleton() {
  return (
    <div
      className="space-y-4"
      aria-busy="true"
      aria-label="Cargando productos del carrito"
    >
      {Array.from({ length: 2 }).map((_, index) => (
        <div
          key={index}
          className="flex gap-4 rounded-[2px] border border-[#C2C8C2] bg-white p-4"
        >
          <Skeleton className="h-28 w-24 shrink-0" />
          <div className="flex flex-1 flex-col gap-3">
            <Skeleton className="h-6 w-3/5" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="mt-auto h-9 w-32" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CartPage() {
  const dispatch = useAppDispatch();
  const hydratedItems = useAppSelector(selectHydratedCartItems);
  const pricing = useAppSelector(selectCartPricing);
  const cartCount = useAppSelector(selectCartCount);
  const adjustmentNotices = useAppSelector(selectCartAdjustmentNotices);
  const catalogStatus = useAppSelector(selectCatalogStatus);

  const [checkoutDialogOpen, setCheckoutDialogOpen] = useState(false);

  const isHydrating =
    (catalogStatus === 'loading' || catalogStatus === 'idle') &&
    cartCount > 0 &&
    hydratedItems.length === 0;
  const isEmpty = !isHydrating && hydratedItems.length === 0;

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <header className="mb-8 space-y-2 border-b border-[#C2C8C2] pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
          Raíz Viva · Carrito de Compras
        </p>
        <h1 className="font-serif text-[28px] font-semibold leading-[1.15] text-[#1B1C1B] sm:text-4xl">
          Tu Carrito
        </h1>
      </header>

      {adjustmentNotices.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="mb-6 flex items-start justify-between gap-4 rounded-[4px] border border-[#C2C8C2] bg-[#FFECED] p-4 text-[#3D2325]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 size-5 shrink-0 text-[#3D2325]"
              aria-hidden="true"
            />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                Actualizamos tu carrito según el inventario disponible
              </p>
              <ul className="list-disc space-y-1 pl-4">
                {adjustmentNotices.map((notice) => (
                  <li key={notice.id}>{notice.message}</li>
                ))}
              </ul>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => dispatch(dismissAdjustmentNotices())}
            aria-label="Cerrar aviso de inventario"
            className="min-h-[44px] min-w-[44px] shrink-0 text-[#3D2325] hover:bg-[#3D2325]/10 lg:min-h-9 lg:min-w-9"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      {!isEmpty && !isHydrating && (
        <div className="mb-6">
          <FreeShippingBanner
            subtotalCents={pricing.subtotalCents}
            remainingForFreeShippingCents={
              pricing.remainingForFreeShippingCents
            }
            qualifiesForFreeShipping={pricing.qualifiesForFreeShipping}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_380px] lg:items-start">
        <div className="min-w-0">
          {isHydrating ? (
            <CartItemsSkeleton />
          ) : isEmpty ? (
            <div className="flex flex-col items-center justify-center rounded-[4px] border border-[#C2C8C2] bg-white px-6 py-14 text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[#F5F3F1] text-[#192F23]">
                <ShoppingBag className="size-6" aria-hidden="true" />
              </div>
              <h2 className="font-serif text-2xl font-semibold text-[#1B1C1B]">
                Tu carrito está vacío
              </h2>
              <p className="mt-2 max-w-md text-base leading-[1.5] text-[#424844]">
                Explora nuestro catálogo botánico y agrega tus fórmulas naturales
                favoritas para comenzar tu pedido.
              </p>
              <Button asChild className="mt-6">
                <Link to="/">Explorar catálogo</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {hydratedItems.map((item) => (
                <CartItemRow key={item.productId} item={item} />
              ))}
              <div className="pt-2">
                <Button
                  asChild
                  variant="ghost"
                  className="gap-2 px-0 text-[#192F23] hover:bg-transparent hover:underline"
                >
                  <Link to="/">
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    Seguir explorando el catálogo
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </div>

        <OrderSummaryCard
          pricing={pricing}
          itemCount={hydratedItems.reduce((sum, item) => sum + item.quantity, 0)}
          onCheckoutClick={() => setCheckoutDialogOpen(true)}
        />
      </div>

      <CheckoutPlaceholderDialog
        open={checkoutDialogOpen}
        onOpenChange={setCheckoutDialogOpen}
      />
    </section>
  );
}
