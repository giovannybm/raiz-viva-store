import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export interface StockBadgeProps {
  stock: number;
  className?: string;
}

export function StockBadge({ stock, className }: StockBadgeProps) {
  if (stock <= 0) {
    return (
      <Badge
        variant="destructive"
        className={cn(
          'border-transparent bg-[var(--stock-out-bg)] text-[var(--stock-out-ink)]',
          className,
        )}
      >
        Agotado
      </Badge>
    );
  }

  if (stock === 1) {
    return (
      <Badge
        variant="secondary"
        className={cn(
          'border-transparent bg-[var(--stock-low-bg)] text-[var(--stock-low-ink)]',
          className,
        )}
      >
        Última unidad
      </Badge>
    );
  }

  if (stock <= 3) {
    return (
      <Badge
        variant="secondary"
        className={cn(
          'border-transparent bg-[var(--stock-low-bg)] text-[var(--stock-low-ink)]',
          className,
        )}
      >
        Últimas {stock} unidades
      </Badge>
    );
  }

  return (
    <Badge
      variant="secondary"
      className={cn(
        'border-transparent bg-[var(--stock-in-bg)] text-[var(--stock-in-ink)]',
        className,
      )}
    >
      En stock
    </Badge>
  );
}
