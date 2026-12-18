import { Link, useLocation, useNavigate } from 'react-router';
import { Leaf, Search, ShoppingBag } from 'lucide-react';
import type { ProductCategory } from '@raiz-viva/shared';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { selectCartCount } from '@/store/slices/cart.slice';
import { selectCatalogFilters, setCategoryFilter, setSearchQuery } from '@/store/slices/catalog.slice';
import { cn } from '@/lib/utils';

const quickCategories: ReadonlyArray<{ label: string; category: ProductCategory | null }> = [
  { label: 'Catálogo', category: null },
  { label: 'Adaptógenos', category: 'Adaptógenos' },
  { label: 'Infusiones', category: 'Infusiones & Té' },
  { label: 'Despensa', category: 'Despensa Viva' },
];

export function Header() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const cartCount = useAppSelector(selectCartCount);
  const filters = useAppSelector(selectCatalogFilters);
  const isCatalogRoute = pathname === '/';
  const isCartActive = pathname === '/cart';
  const cartAriaLabel = cartCount === 0
    ? 'Carrito de compras, vacío'
    : `Carrito de compras, ${cartCount} ${cartCount === 1 ? 'producto' : 'productos'}`;

  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur-sm">
      <div className={cn('mx-auto grid min-h-16 max-w-7xl grid-cols-[1fr_auto] items-center gap-x-3 px-4 sm:px-6 lg:flex lg:gap-5 lg:px-8', isCatalogRoute && 'max-lg:grid-rows-[3.5rem_auto]')}>
        <Link
          to="/"
          onClick={() => dispatch(setCategoryFilter(null))}
          className="inline-flex min-h-11 w-fit shrink-0 items-center gap-2.5 rounded-full text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
            <Leaf className="size-4" aria-hidden="true" />
          </span>
          <span className="whitespace-nowrap font-display text-2xl tracking-tight">raíz viva</span>
        </Link>

        <nav aria-label="Navegación principal" className="hidden items-center gap-1 lg:flex">
          {quickCategories.map(({ label, category }) => {
            const isActive = isCatalogRoute && filters.category === category;
            return (
              <Link
                key={label}
                to={category ? `/?category=${encodeURIComponent(category)}` : '/'}
                onClick={() => dispatch(setCategoryFilter(category))}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  isActive ? 'bg-secondary text-primary' : 'text-muted-foreground hover:bg-surface-panel hover:text-primary',
                )}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <form
          role="search"
          className={cn('relative col-span-2 row-start-2 mb-3 w-full min-w-0 lg:mb-0 lg:ml-auto lg:block lg:max-w-xs', !isCatalogRoute && 'hidden')}
          onSubmit={(event) => {
            event.preventDefault();
            if (!isCatalogRoute && filters.q.trim()) void navigate('/');
          }}
        >
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={filters.q}
              onChange={(event) => dispatch(setSearchQuery(event.target.value))}
              placeholder="Buscar botánicos…"
              aria-label="Buscar productos"
              className="h-11 w-full rounded-full border border-input bg-background pl-10 pr-4 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring lg:text-sm"
            />
        </form>

        <Link
          to="/cart"
          aria-label={cartAriaLabel}
          aria-current={isCartActive ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            isCartActive ? 'bg-secondary text-primary' : 'bg-primary text-primary-foreground hover:bg-primary-hover',
          )}
        >
          <ShoppingBag className="size-4" aria-hidden="true" />
          <span className="hidden min-[360px]:inline">Carrito</span>
          {cartCount > 0 && (
            <span data-testid="header-cart-badge" className="grid h-5 min-w-5 place-items-center rounded-full bg-card px-1 font-mono text-[11px] text-primary">
              {cartCount > 99 ? '99+' : cartCount}
            </span>
          )}
        </Link>
      </div>
    </header>
  );
}
