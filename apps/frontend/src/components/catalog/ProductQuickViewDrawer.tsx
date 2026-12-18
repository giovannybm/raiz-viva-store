import { useEffect, useState, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';
import { ExternalLink, Minus, Plus, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import type { ProductDto } from '@raiz-viva/shared';
import { StockBadge } from '@/components/catalog/StockBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { formatCOP } from '@/lib/format-currency';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  addToCart,
  selectCartQuantityByProductId,
} from '@/store/slices/cart.slice';
import { setCategoryFilter } from '@/store/slices/catalog.slice';

export interface ProductQuickViewDrawerProps {
  product: ProductDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
}

export function ProductQuickViewDrawer({
  product,
  open,
  onOpenChange,
  trigger,
}: ProductQuickViewDrawerProps) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState(1);

  const cartQty = useAppSelector((state) =>
    selectCartQuantityByProductId(state, product.id),
  );

  useEffect(() => {
    if (open) {
      setQuantity(1);
    }
  }, [open, product.id]);

  const availableToAdd = Math.max(0, product.stock - cartQty);
  const isOutOfStock = product.stock <= 0;
  const isAtStockLimit = !isOutOfStock && availableToAdd === 0;
  const isDisabled = isOutOfStock || isAtStockLimit;
  const effectiveQuantity =
    availableToAdd > 0 ? Math.min(Math.max(1, quantity), availableToAdd) : 1;

  const handleCategoryClick = () => {
    dispatch(setCategoryFilter(product.category));
    onOpenChange(false);
    void navigate(`/?category=${encodeURIComponent(product.category)}`);
  };

  const handleAddToCart = () => {
    if (isDisabled) {
      return;
    }

    dispatch(
      addToCart({
        productId: product.id,
        quantity: effectiveQuantity,
        maxStock: product.stock,
      }),
    );

    onOpenChange(false);
    toast.success(`${product.name} agregado al carrito`, {
      action: {
        label: 'Ver carrito',
        onClick: () => navigate('/cart'),
      },
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-full max-w-full flex-col overflow-y-auto p-4 max-sm:top-auto max-sm:h-auto max-sm:max-h-[90dvh] max-sm:rounded-t-3xl max-sm:rounded-bl-none max-sm:border-t max-sm:pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=open]:slide-in-from-bottom sm:max-w-md sm:p-6"
      >
        <SheetHeader className="space-y-1.5 pr-8 text-left">
          <button
            type="button"
            onClick={handleCategoryClick}
            className="w-fit text-xs font-semibold uppercase tracking-[0.06em] text-[#424844] underline-offset-4 transition-colors hover:text-[#192F23] hover:underline cursor-pointer"
          >
            {product.category}
          </button>
          <SheetTitle className="font-display text-2xl leading-tight text-primary">
            {product.name}
          </SheetTitle>
          <SheetDescription className="text-xs leading-[1.45] text-[#424844] break-words">
            {product.presentation}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 flex flex-1 flex-col gap-4">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border bg-surface-frame">
            <img
              src={product.imageUrl}
              alt={product.name}
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute left-3 top-3">
              <StockBadge stock={product.stock} />
            </div>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <p className="font-mono text-xl font-medium text-[#1B1C1B] tabular-nums">
                {formatCOP(product.priceCents)}
              </p>
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#424844]">
                IVA incluido
              </span>
            </div>
            <span className="font-mono text-xs text-[#424844] tabular-nums">
              Lote {product.batchNumber}
            </span>
          </div>

          <p className="text-sm leading-[1.55] text-[#424844]">
            {product.description}
          </p>

          <div className="rounded-2xl border bg-surface-panel p-3 text-sm">
            <p className="font-semibold uppercase tracking-[0.06em] text-[#1B1C1B]">
              Ingredientes activos
            </p>
            <p className="mt-1 leading-[1.45] text-[#424844]">
              {product.activeIngredients}
            </p>
          </div>

          {product.certifications.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {product.certifications.map((cert) => (
                <Badge key={cert} variant="secondary">
                  {cert}
                </Badge>
              ))}
            </div>
          )}

          <Separator />

          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div
                className="inline-flex w-fit items-center rounded-full border bg-card"
                role="group"
                aria-label="Seleccionar cantidad en vista rápida"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isDisabled || effectiveQuantity <= 1}
                  onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}
                  aria-label="Disminuir cantidad"
                  className="min-h-[44px] min-w-[44px] rounded-none"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </Button>
                <span className="min-w-[40px] px-2 text-center font-mono text-sm text-[#1B1C1B] tabular-nums">
                  {isDisabled ? 0 : effectiveQuantity}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isDisabled || effectiveQuantity >= availableToAdd}
                  onClick={() =>
                    setQuantity((prev) => Math.min(availableToAdd, prev + 1))
                  }
                  aria-label="Aumentar cantidad"
                  className="min-h-[44px] min-w-[44px] rounded-none"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </Button>
              </div>

              <Button
                type="button"
                className="min-h-[44px] w-full flex-1"
                disabled={isDisabled}
                onClick={handleAddToCart}
              >
                <ShoppingBag className="size-4" aria-hidden="true" />
                <span>{isOutOfStock ? 'Agotado' : 'Agregar al carrito'}</span>
              </Button>
            </div>

            {isAtStockLimit && (
              <p className="text-xs text-[#424844]" role="status">
                Máximo disponible en inventario ({product.stock} uds.)
              </p>
            )}
          </div>
        </div>

        <SheetFooter className="mt-5 border-t border-[#C2C8C2] pt-4">
          <Button
            variant="outline"
            className="min-h-[44px] w-full"
            asChild
            onClick={() => onOpenChange(false)}
          >
            <Link to={`/products/${product.slug}`}>
              <span>Ver ficha completa del producto</span>
              <ExternalLink className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
