import { useEffect } from 'react';
import { AlertCircle, Search, X } from 'lucide-react';
import { CatalogFilters } from '@/components/catalog/CatalogFilters';
import { ProductCard } from '@/components/catalog/ProductCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  fetchCatalog,
  resetFilters,
  selectCatalogError,
  selectCatalogFilters,
  selectCatalogStatus,
  selectFilteredProducts,
  setSearchQuery,
  setSortOrder,
  type CatalogSortOrder,
} from '@/store/slices/catalog.slice';

function CatalogGridSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3"
      aria-busy="true"
      aria-label="Cargando catálogo de productos"
    >
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="flex flex-col overflow-hidden rounded-[2px] border border-[#C2C8C2] bg-white"
        >
          <Skeleton className="aspect-[4/5] w-full rounded-none" />
          <div className="flex flex-col gap-3 p-4 lg:p-6">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-4/5" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="mt-2 h-5 w-32" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CatalogPage() {
  const dispatch = useAppDispatch();
  const status = useAppSelector(selectCatalogStatus);
  const error = useAppSelector(selectCatalogError);
  const filters = useAppSelector(selectCatalogFilters);
  const products = useAppSelector(selectFilteredProducts);

  useEffect(() => {
    if (status === 'idle') {
      void dispatch(fetchCatalog());
    }
  }, [dispatch, status]);

  const isLoading = status === 'loading' || status === 'idle';
  const isError = status === 'failed';
  const isEmpty = status === 'succeeded' && products.length === 0;

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <header className="mb-8 space-y-2 border-b border-[#C2C8C2] pb-6 lg:mb-10">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
          Colección Raíz Viva
        </p>
        <h1 className="font-serif text-[28px] font-semibold leading-[1.15] text-[#1B1C1B] sm:text-4xl">
          Catálogo Botánico
        </h1>
        <p className="max-w-2xl text-base leading-[1.5] text-[#424844]">
          Adaptógenos, infusiones, minerales y extractos puros formulados con ingredientes trazables e inventario actualizado en tiempo real.
        </p>
      </header>

      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <CatalogFilters variant="sidebar" />

        <div className="min-w-0 flex-1 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#424844]"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={filters.q}
                onChange={(event) => dispatch(setSearchQuery(event.target.value))}
                placeholder="Buscar adaptógenos, ingredientes o fórmulas..."
                aria-label="Buscar productos"
                className="pl-9 pr-10"
              />
              {filters.q.length > 0 && (
                <button
                  type="button"
                  onClick={() => dispatch(setSearchQuery(''))}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1 top-1/2 inline-flex min-h-[36px] min-w-[36px] -translate-y-1/2 items-center justify-center rounded-[2px] text-[#424844] transition-colors duration-150 hover:bg-[#F5F3F1] hover:text-[#1B1C1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] cursor-pointer"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <CatalogFilters variant="sheet" />

              <div className="min-w-0 flex-1 sm:w-[220px] sm:flex-none">
                <Select
                  value={filters.sort}
                  onValueChange={(value) =>
                    dispatch(setSortOrder(value as CatalogSortOrder))
                  }
                >
                  <SelectTrigger aria-label="Ordenar productos">
                    <SelectValue placeholder="Ordenar por" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="featured">Destacados</SelectItem>
                    <SelectItem value="price_asc">Precio: menor a mayor</SelectItem>
                    <SelectItem value="price_desc">Precio: mayor a menor</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {status === 'succeeded' && (
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
              {products.length === 1
                ? '1 producto disponible'
                : `${products.length} productos disponibles`}
            </p>
          )}

          {isLoading && <CatalogGridSkeleton />}

          {isError && (
            <div
              role="alert"
              className="flex flex-col items-center justify-center gap-4 rounded-[4px] border border-[#BA1A1A]/40 bg-[#FFDAD6]/40 px-6 py-12 text-center"
            >
              <AlertCircle className="size-8 text-[#93000A]" aria-hidden="true" />
              <div className="max-w-md space-y-1">
                <p className="font-serif text-2xl font-semibold text-[#1B1C1B]">
                  No pudimos cargar el catálogo
                </p>
                <p className="text-base leading-[1.5] text-[#424844]">
                  No pudimos cargar el catálogo en este momento. Verifica tu conexión e intenta nuevamente.
                </p>
                {error && (
                  <p className="sr-only">{error}</p>
                )}
              </div>
              <Button
                type="button"
                variant="default"
                onClick={() => void dispatch(fetchCatalog())}
              >
                Reintentar
              </Button>
            </div>
          )}

          {isEmpty && (
            <div className="flex flex-col items-center justify-center gap-4 rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] px-6 py-14 text-center">
              <div className="max-w-md space-y-2">
                <h2 className="font-serif text-2xl font-semibold text-[#1B1C1B]">
                  No encontramos productos
                </h2>
                <p className="text-base leading-[1.5] text-[#424844]">
                  Ningún producto coincide con tu búsqueda o filtros actuales. Limpia los filtros para ver toda la colección.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => dispatch(resetFilters())}
              >
                Limpiar filtros
              </Button>
            </div>
          )}

          {status === 'succeeded' && products.length > 0 && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
