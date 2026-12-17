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
      <Card className="group flex h-full min-w-0 flex-col overflow-hidden bg-white transition-colors duration-150 hover:border-[#192F23]/50">
        <Link
          to={productHref}
          className="relative block aspect-[4/5] w-full overflow-hidden border-b border-[#C2C8C2] bg-[#EFEEEB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#192F23]"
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

        <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 lg:p-5">
          <div className="min-w-0 space-y-1.5">
            <button
              type="button"
              onClick={handleCategoryClick}
              className="block max-w-full truncate text-left text-xs font-semibold uppercase tracking-[0.06em] text-[#424844] underline-offset-4 transition-colors hover:text-[#192F23] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] cursor-pointer"
            >
              {product.category}
            </button>

            <h2 className="font-serif text-xl font-semibold leading-[1.2] text-[#1B1C1B]">
              <Link
                to={productHref}
                className="line-clamp-2 break-words rounded-[2px] transition-colors duration-150 hover:text-[#192F23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2"
              >
                {product.name}
              </Link>
            </h2>
          </div>

          <p className="line-clamp-2 break-words text-xs leading-[1.45] text-[#424844]">
            {product.presentation}
          </p>

          <div className="mt-auto space-y-2.5 pt-2">
            <p className="font-mono text-base font-normal text-[#1B1C1B] tabular-nums">
              {formatCOP(product.priceCents)}
            </p>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                className="min-h-[44px] w-full sm:min-h-10"
                disabled={isDisabled}
                onClick={handleAddToCart}
              >
                <ShoppingBag className="size-4 shrink-0" aria-hidden="true" />
                <span>{isOutOfStock ? 'Agotado' : 'Agregar al carrito'}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] w-full sm:min-h-9"
                onClick={() => setQuickViewOpen(true)}
              >
                <Eye className="size-4 shrink-0" aria-hidden="true" />
                <span>Vista rápida</span>
              </Button>
            </div>

            {isAtStockLimit && (
              <p className="text-xs text-[#424844]" role="status">
                Máximo disponible en inventario ({product.stock} uds.)
              </p>
            )}
          </div>
        </div>
      </Card>

      <ProductQuickViewDrawer
        product={product}
        open={quickViewOpen}
        onOpenChange={setQuickViewOpen}
      />
    </>
  );
}
