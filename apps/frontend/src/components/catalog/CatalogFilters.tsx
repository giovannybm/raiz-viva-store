import { useSearchParams } from 'react-router';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { PRODUCT_CATEGORIES, type ProductCategory } from '@raiz-viva/shared';
import { cn } from '@/lib/utils';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  selectAvailableCertifications,
  selectCatalogFilters,
  setCategoryFilter,
  setCertificationFilter,
} from '@/store/slices/catalog.slice';

const pillClass = 'inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-full border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function CatalogCategoryFilters() {
  const dispatch = useAppDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const { category } = useAppSelector(selectCatalogFilters);

  function selectCategory(value: ProductCategory | null) {
    const nextCategory = category === value ? null : value;
    const nextParams = new URLSearchParams(searchParams);
    if (nextCategory) nextParams.set('category', nextCategory);
    else nextParams.delete('category');
    dispatch(setCategoryFilter(nextCategory));
    setSearchParams(nextParams, { preventScrollReset: true });
  }

  return (
    <div className="-mx-1 flex max-w-full gap-2 overflow-x-auto p-1 sm:flex-wrap sm:overflow-visible" role="group" aria-label="Filtrar por categoría">
      {[null, ...PRODUCT_CATEGORIES].map((value) => (
        <button
          key={value ?? 'all'}
          type="button"
          aria-pressed={category === value}
          onClick={() => selectCategory(value)}
          className={cn(
            pillClass,
            category === value
              ? 'border-primary bg-primary text-primary-foreground hover:bg-primary-hover'
              : 'border-border bg-card text-foreground hover:border-primary hover:bg-surface-panel',
          )}
        >
          {value ?? 'Todos'}
        </button>
      ))}
    </div>
  );
}

export function CatalogCertificationFilters() {
  const dispatch = useAppDispatch();
  const { certification } = useAppSelector(selectCatalogFilters);
  const certifications = useAppSelector(selectAvailableCertifications);

  if (certifications.length === 0) return null;

  return (
    <details className="group min-w-0 open:basis-full">
      <summary className={cn(pillClass, 'w-fit max-w-full list-none gap-2 text-primary [&::-webkit-details-marker]:hidden', certification ? 'border-primary bg-secondary' : 'border-border bg-card hover:border-primary')}>
        <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
        Certificaciones{certification && `: ${certification}`}
        <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-3 flex flex-wrap gap-2 rounded-2xl border bg-surface-panel p-3" role="group" aria-label="Filtrar por certificación">
        {certifications.map((cert) => (
          <button
            key={cert}
            type="button"
            aria-pressed={certification === cert}
            onClick={() => dispatch(setCertificationFilter(certification === cert ? null : cert))}
            className={cn(
              pillClass, 'max-w-full shrink text-left',
              certification === cert
                ? 'border-primary bg-secondary text-primary'
                : 'border-border bg-card text-muted-foreground hover:border-primary hover:text-primary',
            )}
          >
            {cert}
          </button>
        ))}
      </div>
    </details>
  );
}
