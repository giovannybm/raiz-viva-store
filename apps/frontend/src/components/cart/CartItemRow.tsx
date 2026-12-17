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
    <article className="flex flex-col gap-4 rounded-[2px] border border-[#C2C8C2] bg-white p-4 sm:flex-row sm:items-start sm:gap-5 lg:p-5">
      <Link
        to={`/products/${product.slug}`}
        className="block h-28 w-24 shrink-0 overflow-hidden rounded-[2px] bg-[#EFEEEB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2"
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
              className="block font-serif text-xl font-semibold leading-[1.2] text-[#1B1C1B] transition-colors duration-150 hover:text-[#192F23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2"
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
            <div className="inline-flex items-center rounded-[2px] border border-[#C2C8C2] bg-[#FAF9F7]">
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

          <p className="font-mono text-base font-medium text-[#1B1C1B] tabular-nums">
            {formatCOP(lineSubtotalCents)}
          </p>
        </div>
      </div>
    </article>
  );
}
