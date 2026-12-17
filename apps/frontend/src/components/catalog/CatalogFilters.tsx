import { useState } from 'react';
import { useNavigate } from 'react-router';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { PRODUCT_CATEGORIES, type ProductCategory } from '@raiz-viva/shared';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  resetFilters,
  selectAvailableCertifications,
  selectCatalogFilters,
  selectHasActiveFilters,
  setCategoryFilter,
  setCertificationFilter,
} from '@/store/slices/catalog.slice';

export interface CatalogFiltersProps {
  variant?: 'sidebar' | 'sheet';
}

function FilterFacetList() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const filters = useAppSelector(selectCatalogFilters);
  const certifications = useAppSelector(selectAvailableCertifications);
  const hasActiveFilters = useAppSelector(selectHasActiveFilters);

  const handleSelectAllCategories = () => {
    dispatch(setCategoryFilter(null));
    void navigate('/');
  };

  const handleCategoryToggle = (category: ProductCategory) => {
    const nextCategory = filters.category === category ? null : category;
    dispatch(setCategoryFilter(nextCategory));
    void navigate(
      nextCategory ? `/?category=${encodeURIComponent(nextCategory)}` : '/',
    );
  };

  const handleResetAll = () => {
    dispatch(resetFilters());
    void navigate('/');
  };

  const handleCertificationToggle = (certification: string) => {
    dispatch(
      setCertificationFilter(
        filters.certification === certification ? null : certification,
      ),
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
          Categorías
        </h3>
        <div className="flex flex-col gap-1.5" role="group" aria-label="Filtrar por categoría">
          <button
            type="button"
            onClick={handleSelectAllCategories}
            aria-pressed={filters.category === null}
            className={cn(
              'flex min-h-[40px] w-full items-center justify-between rounded-[2px] border px-3 py-2 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 cursor-pointer',
              filters.category === null
                ? 'border-[#192F23] bg-[#192F23] font-semibold text-white'
                : 'border-transparent bg-transparent text-[#1B1C1B] hover:border-[#C2C8C2] hover:bg-white',
            )}
          >
            <span>Todas las categorías</span>
          </button>

          {PRODUCT_CATEGORIES.map((category) => {
            const isSelected = filters.category === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => handleCategoryToggle(category)}
                aria-pressed={isSelected}
                className={cn(
                  'flex min-h-[40px] w-full items-center justify-between rounded-[2px] border px-3 py-2 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 cursor-pointer',
                  isSelected
                    ? 'border-[#192F23] bg-[#192F23] font-semibold text-white'
                    : 'border-transparent bg-transparent text-[#1B1C1B] hover:border-[#C2C8C2] hover:bg-white',
                )}
              >
                <span>{category}</span>
              </button>
            );
          })}
        </div>
      </div>

      {certifications.length > 0 && (
        <>
          <Separator />
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
              Certificaciones
            </h3>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Filtrar por certificación"
            >
              {certifications.map((cert) => {
                const isSelected = filters.certification === cert;
                return (
                  <button
                    key={cert}
                    type="button"
                    onClick={() => handleCertificationToggle(cert)}
                    aria-pressed={isSelected}
                    className={cn(
                      'inline-flex min-h-[36px] items-center rounded-[2px] border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.06em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 cursor-pointer',
                      isSelected
                        ? 'border-[#192F23] bg-[#192F23] text-white'
                        : 'border-[#C2C8C2] bg-white text-[#1B1C1B] hover:border-[#192F23] hover:text-[#192F23]',
                    )}
                  >
                    {cert}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {hasActiveFilters && (
        <>
          <Separator />
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleResetAll}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>Limpiar filtros</span>
          </Button>
        </>
      )}
    </div>
  );
}

export function CatalogFilters({ variant = 'sidebar' }: CatalogFiltersProps) {
  const [open, setOpen] = useState(false);
  const filters = useAppSelector(selectCatalogFilters);

  const activeFacetCount =
    (filters.category !== null ? 1 : 0) +
    (filters.certification !== null ? 1 : 0);

  if (variant === 'sheet') {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] shrink-0 lg:hidden"
            aria-label="Abrir filtros del catálogo"
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            <span>Filtros</span>
            {activeFacetCount > 0 && (
              <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#192F23] px-1.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                {activeFacetCount}
              </span>
            )}
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[85vw] max-w-[340px] overflow-y-auto sm:max-w-sm">
          <SheetHeader>
            <SheetTitle>Filtros</SheetTitle>
            <SheetDescription>
              Refina el catálogo por categoría botánica y certificaciones.
            </SheetDescription>
          </SheetHeader>

          <div className="py-2">
            <FilterFacetList />
          </div>

          <SheetFooter>
            <Button
              type="button"
              className="w-full"
              onClick={() => setOpen(false)}
            >
              Aplicar filtros
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <aside
      aria-label="Filtros del catálogo"
      className="hidden w-[260px] shrink-0 lg:block"
    >
      <div className="sticky top-24 rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] p-6">
        <h2 className="mb-4 font-serif text-2xl font-semibold leading-[1.2] text-[#1B1C1B]">
          Filtros
        </h2>
        <FilterFacetList />
      </div>
    </aside>
  );
}
