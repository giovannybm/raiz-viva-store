import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Eye, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import type { ProductDto } from '@raiz-viva/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StockBadge } from '@/components/catalog/StockBadge';
import { ProductQuickViewDrawer } from '@/components/catalog/ProductQuickViewDrawer';
import { formatCOP } from '@/lib/format-currency';
import { trackProductEvent } from '@/lib/observability';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  addToCart,
  selectCartQuantityByProductId,
} from '@/store/slices/cart.slice';
import { setCategoryFilter } from '@/store/slices/catalog.slice';

export interface ProductCardProps {
  product: ProductDto;
}

export function ProductCard({ product }: ProductCardProps) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [quickViewOpen, setQuickViewOpen] = useState(false);

  const cartQty = useAppSelector((state) =>
    selectCartQuantityByProductId(state, product.id),
  );
  const availableToAdd = Math.max(0, product.stock - cartQty);
  const isOutOfStock = product.stock <= 0;
  const isAtStockLimit = !isOutOfStock && availableToAdd === 0;
  const isDisabled = isOutOfStock || isAtStockLimit;

  const productHref = `/products/${product.slug}`;

  const handleCategoryClick = () => {
    dispatch(setCategoryFilter(product.category));
    void navigate(`/?category=${encodeURIComponent(product.category)}`);
  };

  const handleAddToCart = () => {
    if (isDisabled) {
      return;
    }

    dispatch(
      addToCart({
        productId: product.id,
        quantity: 1,
        maxStock: product.stock,
      }),
    );

    toast.success(`${product.name} agregado al carrito`, {
      action: {
        label: 'Ver carrito',
        onClick: () => navigate('/cart'),
      },
    });
  };

  return (
    <>
      <Card className="group flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border-border bg-card p-2 shadow-sm transition-shadow hover:shadow-md">
        <Link
          to={productHref}
          className="relative block aspect-[4/3] w-full overflow-hidden rounded-2xl bg-surface-frame focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <img
            src={product.imageUrl}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute left-3 top-3">
            <StockBadge stock={product.stock} />
          </div>
        </Link>

        <div className="flex min-w-0 flex-1 flex-col gap-2 px-2 pb-2 pt-3 sm:px-4 sm:pb-4">
          <div className="min-w-0 space-y-1.5">
            <button
              type="button"
              onClick={handleCategoryClick}
              className="max-w-full cursor-pointer rounded-full bg-secondary px-2.5 py-1 text-left text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {product.category}
            </button>

            <h2 className="font-display text-lg leading-tight text-foreground sm:text-xl">
              <Link
                to={productHref}
                className="block wrap-break-word rounded-sm hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {product.name}
              </Link>
            </h2>
          </div>

          <p className="line-clamp-2 wrap-break-word text-sm text-muted-foreground">
            {product.presentation}
          </p>

          <div className="mt-auto space-y-2.5 pt-2">
            <p className="font-mono text-base font-semibold text-primary tabular-nums">
              {formatCOP(product.priceCents)}
            </p>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                className="min-h-11 w-full whitespace-normal px-2 sm:px-4"
                disabled={isDisabled}
                onClick={handleAddToCart}
              >
                <ShoppingBag className="size-4 shrink-0" aria-hidden="true" />
                <span>{isOutOfStock ? 'Agotado' : 'Agregar al carrito'}</span>
              </Button>

              <ProductQuickViewDrawer
                product={product}
                open={quickViewOpen}
                onOpenChange={(open) => {
                  setQuickViewOpen(open);
                  if (open) trackProductEvent('quick_view_opened', { productId: product.id });
                }}
                trigger={(
                  <Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal px-2 sm:px-4">
                    <Eye className="size-4 shrink-0" aria-hidden="true" />
                    <span>Vista rápida</span>
                  </Button>
                )}
              />
            </div>

            {isAtStockLimit && (
              <p className="text-xs text-muted-foreground" role="status">
                Máximo disponible en inventario ({product.stock} uds.)
              </p>
            )}
          </div>
        </div>
      </Card>
    </>
  );
}
