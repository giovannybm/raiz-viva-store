import { Link } from 'react-router';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatCOP } from '@/lib/format-currency';
import { useAppDispatch } from '@/store/hooks';
import {
  removeFromCart,
  restoreItem,
  updateQuantity,
  type HydratedCartItem,
} from '@/store/slices/cart.slice';

export interface CartItemRowProps {
  item: HydratedCartItem;
}

export function CartItemRow({ item }: CartItemRowProps) {
  const dispatch = useAppDispatch();
  const { product, quantity, lineSubtotalCents } = item;

  const isAtMaxStock = quantity >= product.stock;
  const isAtMinQty = quantity <= 1;

  function handleDecrement() {
    if (isAtMinQty) {
      return;
    }
    dispatch(
      updateQuantity({
        productId: product.id,
        quantity: quantity - 1,
        maxStock: product.stock,
      }),
    );
  }

  function handleIncrement() {
    if (isAtMaxStock) {
      return;
    }
    dispatch(
      updateQuantity({
        productId: product.id,
        quantity: quantity + 1,
        maxStock: product.stock,
      }),
    );
  }

  function handleRemove() {
    const removedQuantity = quantity;
    dispatch(removeFromCart(product.id));
    toast(`Se eliminó ${product.name} del carrito`, {
      action: {
        label: 'Deshacer',
        onClick: () => {
          dispatch(
            restoreItem({
              productId: product.id,
              quantity: removedQuantity,
              maxStock: product.stock,
            }),
          );
        },
      },
    });
  }

  return (
    <article className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-3xl border bg-card p-3 shadow-sm sm:gap-5 sm:p-5">
      <Link
        to={`/products/${product.slug}`}
        className="block h-20 w-16 overflow-hidden rounded-xl bg-surface-frame focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-28 sm:w-24"
      >
        <img
          src={product.imageUrl}
          alt={product.name}
          className="h-full w-full object-cover"
        />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <Link
              to={`/products/${product.slug}`}
              className="block wrap-break-word font-display text-lg leading-tight text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:text-xl"
            >
              {product.name}
            </Link>
            <p className="break-words text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
              {product.presentation}
            </p>
            <p className="font-mono text-xs text-[#424844] tabular-nums">
              {formatCOP(product.priceCents)} c/u
            </p>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleRemove}
            aria-label={`Eliminar ${product.name}`}
            className="min-h-[44px] min-w-[44px] shrink-0 text-[#424844] hover:bg-[#FFDAD6]/60 hover:text-[#BA1A1A] lg:min-h-9 lg:min-w-9"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="space-y-1">
            <div className="inline-flex items-center rounded-full border bg-background">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleDecrement}
                disabled={isAtMinQty}
                aria-label={`Disminuir cantidad de ${product.name}`}
                className="min-h-[44px] min-w-[44px] rounded-none lg:min-h-9 lg:min-w-9"
              >
                <Minus className="size-4" aria-hidden="true" />
              </Button>
              <span
                className="min-w-[2.5rem] text-center font-mono text-sm font-medium text-[#1B1C1B] tabular-nums"
                aria-label={`Cantidad de ${product.name}`}
              >
                {quantity}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleIncrement}
                disabled={isAtMaxStock}
                aria-label={`Aumentar cantidad de ${product.name}`}
                className="min-h-[44px] min-w-[44px] rounded-none lg:min-h-9 lg:min-w-9"
              >
                <Plus className="size-4" aria-hidden="true" />
              </Button>
            </div>
            {isAtMaxStock && (
              <p className="text-xs text-[#424844]">
                Máximo disponible en inventario ({product.stock} uds.)
              </p>
            )}
          </div>

          <p className="font-mono text-sm font-semibold text-primary tabular-nums sm:text-base">
            {formatCOP(lineSubtotalCents)}
          </p>
        </div>
      </div>
    </article>
  );
}
