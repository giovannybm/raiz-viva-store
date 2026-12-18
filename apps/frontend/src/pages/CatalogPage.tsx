import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { AlertCircle, ArrowDown, Leaf, RotateCcw } from 'lucide-react';
import { FREE_SHIPPING_THRESHOLD_CENTS, PRODUCT_CATEGORIES, type ProductCategory } from '@raiz-viva/shared';
import { CatalogCategoryFilters, CatalogCertificationFilters } from '@/components/catalog/CatalogFilters';
import { ProductCard } from '@/components/catalog/ProductCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCOP } from '@/lib/format-currency';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  fetchCatalog,
  resetFilters,
  selectCatalogFilters,
  selectCatalogStatus,
  selectFilteredProducts,
  selectHasActiveFilters,
  setCategoryFilter,
  setSortOrder,
  type CatalogSortOrder,
} from '@/store/slices/catalog.slice';

const gridClass = 'grid grid-cols-1 gap-4 min-[380px]:grid-cols-2 lg:grid-cols-3 lg:gap-6';

function CatalogGridSkeleton() {
  return (
    <div className={gridClass} aria-busy="true" aria-label="Cargando catálogo de productos">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-3xl border bg-card">
          <Skeleton className="aspect-[4/3] w-full rounded-none" />
          <div className="space-y-3 p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-4/5" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-11 w-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CatalogPage() {
  const dispatch = useAppDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const status = useAppSelector(selectCatalogStatus);
  const filters = useAppSelector(selectCatalogFilters);
  const products = useAppSelector(selectFilteredProducts);
  const hasActiveFilters = useAppSelector(selectHasActiveFilters);
  const prevCategoryParamRef = useRef<string | null>(null);
  const categoryParam = searchParams.get('category');

  useEffect(() => {
    if (status === 'idle') void dispatch(fetchCatalog());
  }, [dispatch, status]);

  useEffect(() => {
    if (categoryParam && (PRODUCT_CATEGORIES as readonly string[]).includes(categoryParam)) {
      if (filters.category !== categoryParam) dispatch(setCategoryFilter(categoryParam as ProductCategory));
    } else if (prevCategoryParamRef.current !== null && categoryParam === null) {
      dispatch(setCategoryFilter(null));
    }
    prevCategoryParamRef.current = categoryParam;
  }, [categoryParam, dispatch, filters.category]);

  function handleResetFilters() {
    dispatch(resetFilters());
    if (searchParams.has('category')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('category');
      setSearchParams(nextParams, { preventScrollReset: true });
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <section aria-labelledby="catalog-hero-title" className="grid items-center gap-4 rounded-3xl border bg-surface-panel p-4 sm:gap-6 sm:p-8 lg:grid-cols-2 lg:gap-10 lg:p-10">
        <div className="flex min-w-0 flex-col items-start gap-4">
          <span className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1.5 text-sm font-semibold text-primary">
            <Leaf className="size-4" aria-hidden="true" /> Botánica funcional · Colombia
          </span>
          <h1 id="catalog-hero-title" className="text-balance font-display text-3xl leading-[1.06] tracking-tight text-primary sm:text-4xl xl:text-6xl">
            Botánica funcional para tu bienestar diario
          </h1>
          <p className="max-w-lg text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
            Extractos de raíz entera, matcha ceremonial y minerales para acompañar tus rituales diarios.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Button asChild>
              <a href="#catalogo">Explorar catálogo <ArrowDown aria-hidden="true" /></a>
            </Button>
            <span className="font-mono text-xs text-muted-foreground">
              Envío gratis desde {formatCOP(FREE_SHIPPING_THRESHOLD_CENTS)}
            </span>
          </div>
        </div>
        <div className="aspect-[2/1] overflow-hidden rounded-2xl bg-surface-frame max-lg:row-start-1 sm:aspect-[16/9]">
          <img
            src="/images/hero-botanical-apothecary.jpg"
            alt="Frascos de vidrio ámbar con adaptógenos, flores de manzanilla y té matcha"
            className="h-full w-full object-cover"
          />
        </div>
      </section>

      <section id="catalogo" tabIndex={-1} aria-label="Catálogo de productos" className="scroll-mt-32 space-y-5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <CatalogCategoryFilters />
          <select
            aria-label="Ordenar productos"
            value={filters.sort}
            onChange={(event) => dispatch(setSortOrder(event.target.value as CatalogSortOrder))}
            className="min-h-11 max-w-full rounded-full border border-input bg-card px-4 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <option value="featured">Destacados</option>
            <option value="price_asc">Precio: menor a mayor</option>
            <option value="price_desc">Precio: mayor a menor</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <CatalogCertificationFilters />
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-sm text-muted-foreground">
              {status === 'succeeded' && `${products.length} ${products.length === 1 ? 'producto' : 'productos'}`}
            </p>
            {hasActiveFilters && (
              <Button type="button" variant="ghost" onClick={handleResetFilters}>
                <RotateCcw aria-hidden="true" /> Limpiar filtros
              </Button>
            )}
          </div>
        </div>

        {(status === 'loading' || status === 'idle') && <CatalogGridSkeleton />}
        {status === 'failed' && (
          <div role="alert" className="flex flex-col items-center gap-4 rounded-3xl border border-destructive/25 bg-destructive-container/40 px-6 py-12 text-center">
            <AlertCircle className="size-8 text-destructive-ink" aria-hidden="true" />
            <h2 className="font-display text-2xl">No pudimos cargar el catálogo</h2>
            <p className="text-muted-foreground">Verifica tu conexión e intenta nuevamente.</p>
            <Button type="button" onClick={() => void dispatch(fetchCatalog())}>Reintentar</Button>
          </div>
        )}
        {status === 'succeeded' && (products.length > 0 ? (
          <div className={gridClass}>
            {products.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        ) : (
          <div className="space-y-3 rounded-3xl border bg-surface-panel px-6 py-14 text-center">
            <h2 className="font-display text-2xl text-primary">No encontramos productos</h2>
            <p className="text-muted-foreground">Ningún producto coincide con tu búsqueda o filtros actuales.</p>
          </div>
        ))}
      </section>
    </div>
  );
}
