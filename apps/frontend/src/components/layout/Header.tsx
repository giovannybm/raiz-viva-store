import { Link, useLocation, useNavigate } from 'react-router';
import { Search, ShoppingBag } from 'lucide-react';
import type { ProductCategory } from '@raiz-viva/shared';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { selectCartCount } from '@/store/slices/cart.slice';
import {
  selectCatalogFilters,
  setCategoryFilter,
  setSearchQuery,
} from '@/store/slices/catalog.slice';
import { cn } from '@/lib/utils';

const QUICK_CATEGORIES: ReadonlyArray<{ label: string; category: ProductCategory }> = [
  { label: 'Adaptógenos', category: 'Adaptógenos' },
  { label: 'Infusiones', category: 'Infusiones & Té' },
  { label: 'Despensa', category: 'Despensa Viva' },
];

export function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const cartCount = useAppSelector(selectCartCount);
  const filters = useAppSelector(selectCatalogFilters);

  const isCatalogRoute = location.pathname === '/';
  const isCatalogAllActive = isCatalogRoute && filters.category === null;
  const isCartActive = location.pathname === '/cart';

  const cartAriaLabel =
    cartCount === 0
      ? 'Carrito de compras, vacío'
      : cartCount === 1
        ? 'Carrito de compras, 1 producto'
        : `Carrito de compras, ${cartCount} productos`;

  function handleQuickCategory(category: ProductCategory | null) {
    dispatch(setCategoryFilter(category));
    const target = category
      ? `/?category=${encodeURIComponent(category)}`
      : '/';
    void navigate(target);
  }

  function handleHeaderSearchChange(value: string) {
    dispatch(setSearchQuery(value));
    if (location.pathname !== '/' && value.trim().length > 0) {
      void navigate('/');
    }
  }

  return (
    <header className="sticky top-0 z-40 h-16 w-full border-b border-[#C2C8C2] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto grid h-full max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <nav
          aria-label="Navegación principal"
          className="flex min-w-0 items-center gap-4 lg:gap-6"
        >
          <Link
            to="/"
            onClick={() => dispatch(setCategoryFilter(null))}
            aria-current={isCatalogAllActive ? 'page' : undefined}
            className={cn(
              'relative inline-flex min-h-[44px] items-center whitespace-nowrap text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2',
              isCatalogAllActive
                ? 'text-[#1B1C1B] after:absolute after:inset-x-0 after:bottom-2.5 after:h-[2px] after:bg-[#192F23]'
                : 'text-[#424844] hover:text-[#1B1C1B]',
            )}
          >
            Catálogo
          </Link>

          {QUICK_CATEGORIES.map(({ label, category }, index) => {
            const isActive = isCatalogRoute && filters.category === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => handleQuickCategory(category)}
                className={cn(
                  'relative min-h-[44px] items-center whitespace-nowrap text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 cursor-pointer',
                  index < 2 ? 'hidden md:inline-flex' : 'hidden lg:inline-flex',
                  isActive
                    ? 'text-[#1B1C1B] after:absolute after:inset-x-0 after:bottom-2.5 after:h-[2px] after:bg-[#192F23]'
                    : 'text-[#424844] hover:text-[#1B1C1B]',
                )}
              >
                {label}
              </button>
            );
          })}
        </nav>

        <div className="flex justify-center">
          <Link
            to="/"
            onClick={() => dispatch(setCategoryFilter(null))}
            className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-[2px] font-serif text-lg font-semibold uppercase tracking-[0.14em] text-[#1B1C1B] transition-opacity duration-150 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 sm:text-2xl sm:tracking-[0.18em]"
          >
            RAÍZ VIVA
          </Link>
        </div>

        <div className="flex items-center justify-end gap-3 sm:gap-4">
          <label className="relative hidden w-44 items-center sm:flex lg:w-56">
            <Search
              className="pointer-events-none absolute left-3 size-4 text-[#424844]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.q}
              onChange={(event) => handleHeaderSearchChange(event.target.value)}
              placeholder="Buscar botánicos..."
              aria-label="Buscar botánicos"
              className="h-9 w-full rounded-[2px] border border-[#C2C8C2] bg-[#F5F3F1] pl-9 pr-3 text-xs font-medium text-[#1B1C1B] placeholder:font-normal placeholder:text-[#8C938E] focus:border-[#192F23] focus:outline-none focus:ring-1 focus:ring-[#192F23]"
            />
          </label>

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
        </div>
      </div>
    </header>
  );
}
