import { Link, useNavigate } from 'react-router';
import { ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import type { ProductDto } from '@raiz-viva/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { StockBadge } from '@/components/catalog/StockBadge';
import { formatCOP } from '@/lib/format-currency';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  addToCart,
  selectCartQuantityByProductId,
} from '@/store/slices/cart.slice';

export interface ProductCardProps {
  product: ProductDto;
}

export function ProductCard({ product }: ProductCardProps) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const cartQty = useAppSelector((state) =>
    selectCartQuantityByProductId(state, product.id),
  );
  const availableToAdd = Math.max(0, product.stock - cartQty);
  const isOutOfStock = product.stock <= 0;
  const isAtStockLimit = !isOutOfStock && availableToAdd === 0;
  const isDisabled = isOutOfStock || isAtStockLimit;

  const productHref = `/products/${product.slug}`;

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
    <Card className="group flex h-full flex-col overflow-hidden bg-white transition-colors duration-150 hover:border-[#192F23]/50">
      <Link
        to={productHref}
        className="relative block aspect-[4/5] w-full overflow-hidden border-b border-[#C2C8C2] bg-[#EFEEEB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#192F23]"
      >
        <img
          src={product.imageUrl}
          alt={product.name}
          loading="lazy"
          className="h-full w-full object-contain p-4 transition-transform duration-200 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute left-3 top-3">
          <StockBadge stock={product.stock} />
        </div>
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-4 lg:p-6">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
            {product.category}
          </p>

          <h2 className="font-serif text-xl font-semibold leading-[1.2] text-[#1B1C1B]">
            <Link
              to={productHref}
              className="line-clamp-2 rounded-[2px] transition-colors duration-150 hover:text-[#192F23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2"
            >
              {product.name}
            </Link>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-normal normal-case tracking-normal text-[#424844]">
            {product.presentation}
          </Badge>
        </div>

        <div className="mt-auto space-y-3 pt-2">
          <p className="font-mono text-base font-normal text-[#1B1C1B] tabular-nums">
            {formatCOP(product.priceCents)}
          </p>

          <Button
            type="button"
            className="w-full"
            disabled={isDisabled}
            onClick={handleAddToCart}
          >
            <ShoppingBag className="size-4" aria-hidden="true" />
            <span>{isOutOfStock ? 'Agotado' : 'Agregar al carrito'}</span>
          </Button>

          {isAtStockLimit && (
            <p className="text-xs text-[#424844]" role="status">
              Máximo disponible en inventario ({product.stock} uds.)
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
