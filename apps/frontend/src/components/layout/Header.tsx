import { Link, useLocation } from 'react-router';
import { Leaf, ShoppingBag } from 'lucide-react';
import { useAppSelector } from '@/store/hooks';
import { selectCartCount } from '@/store/slices/cart.slice';
import { cn } from '@/lib/utils';

export function Header() {
  const location = useLocation();
  const cartCount = useAppSelector(selectCartCount);

  const isCatalogActive =
    location.pathname === '/' || location.pathname.startsWith('/products/');
  const isCartActive = location.pathname === '/cart';

  const cartAriaLabel =
    cartCount === 0
      ? 'Carrito de compras, vacío'
      : cartCount === 1
        ? 'Carrito de compras, 1 producto'
        : `Carrito de compras, ${cartCount} productos`;

  return (
    <header className="sticky top-0 z-40 h-16 w-full border-b border-[#C2C8C2] bg-[#FAF9F7]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[2px] text-[#192F23] transition-opacity duration-150 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2"
        >
          <Leaf className="size-5 shrink-0 text-[#192F23]" aria-hidden="true" />
          <span className="font-serif text-2xl font-semibold tracking-tight text-[#192F23]">
            Raíz Viva
          </span>
        </Link>

        <nav aria-label="Navegación principal" className="flex items-center gap-4 sm:gap-6">
          <Link
            to="/"
            aria-current={isCatalogActive ? 'page' : undefined}
            className={cn(
              'relative inline-flex min-h-[44px] items-center px-1 text-sm font-semibold tracking-[0.02em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2',
              isCatalogActive
                ? 'text-[#192F23] after:absolute after:inset-x-0 after:bottom-2 after:h-[2px] after:bg-[#192F23]'
                : 'text-[#424844] hover:text-[#192F23]',
            )}
          >
            Catálogo
          </Link>

          <Link
            to="/cart"
            aria-label={cartAriaLabel}
            aria-current={isCartActive ? 'page' : undefined}
            className={cn(
              'relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px] border border-transparent text-[#1B1C1B] transition-colors duration-150 hover:bg-[#F5F3F1] hover:text-[#192F23] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2',
              isCartActive && 'border-[#C2C8C2] bg-[#F5F3F1] text-[#192F23]',
            )}
          >
            <ShoppingBag className="size-5" aria-hidden="true" />
            {cartCount > 0 && (
              <span
                data-testid="header-cart-badge"
                className="absolute right-1 top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#192F23] px-1 font-mono text-[11px] font-semibold leading-none text-white tabular-nums"
              >
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </Link>
        </nav>
      </div>
    </header>
  );
}
