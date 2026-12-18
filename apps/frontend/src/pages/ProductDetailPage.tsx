import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Minus,
  Plus,
  ShoppingBag,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ProductDto } from '@raiz-viva/shared';
import { fetchProductByIdOrSlug } from '@/api/products.api';
import { trackProductEvent } from '@/lib/observability';
import { ProductCard } from '@/components/catalog/ProductCard';
import { StockBadge } from '@/components/catalog/StockBadge';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { formatCOP } from '@/lib/format-currency';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  addToCart,
  selectCartQuantityByProductId,
} from '@/store/slices/cart.slice';
import {
  fetchCatalog,
  selectCatalogItems,
  selectCatalogStatus,
  selectProductByIdOrSlug,
  setCategoryFilter,
} from '@/store/slices/catalog.slice';

function ProductDetailSkeleton() {
  return (
    <section
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12"
      aria-busy="true"
      aria-label="Cargando detalle del producto"
    >
      <Skeleton className="mb-6 h-4 w-56" />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="space-y-4">
          <Skeleton className="aspect-square w-full rounded-3xl" />
          <div className="flex gap-2">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-6 w-28" />
          </div>
        </div>
        <div className="space-y-5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-10 w-4/5" />
          <div className="flex gap-2">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-6 w-32" />
          </div>
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      </div>
    </section>
  );
}

export function ProductDetailPage() {
  const { idOrSlug } = useParams<{ idOrSlug: string }>();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const catalogProduct = useAppSelector((state) =>
    idOrSlug ? selectProductByIdOrSlug(state, idOrSlug) : undefined,
  );
  const catalogItems = useAppSelector(selectCatalogItems);
  const catalogStatus = useAppSelector(selectCatalogStatus);

  const [fetchedProduct, setFetchedProduct] = useState<ProductDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(
    Boolean(idOrSlug) && !catalogProduct,
  );
  const [isNotFound, setIsNotFound] = useState<boolean>(!idOrSlug);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState<string | null>(null);

  const product = catalogProduct ?? fetchedProduct;

  const cartQty = useAppSelector((state) =>
    product ? selectCartQuantityByProductId(state, product.id) : 0,
  );

  useEffect(() => {
    if (!idOrSlug) {
      setFetchedProduct(null);
      setIsLoading(false);
      setIsNotFound(true);
      setFetchError(null);
      return;
    }

    if (catalogProduct) {
      setFetchedProduct(null);
      setIsLoading(false);
      setIsNotFound(false);
      setFetchError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setIsNotFound(false);
    setFetchError(null);

    fetchProductByIdOrSlug(idOrSlug)
      .then((data) => {
        if (!cancelled) {
          setFetchedProduct(data);
          setIsLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (
          error instanceof ApiError &&
          (error.status === 404 || error.code === 'PRODUCT_NOT_FOUND')
        ) {
          setIsNotFound(true);
        } else {
          setFetchError(
            'No pudimos cargar el producto en este momento. Verifica tu conexión e intenta nuevamente.',
          );
        }
        setFetchedProduct(null);
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [idOrSlug, catalogProduct, retryCount]);

  useEffect(() => {
    if (catalogStatus === 'idle') {
      void dispatch(fetchCatalog());
    }
  }, [catalogStatus, dispatch]);

  const viewedProductId = product?.id;
  useEffect(() => {
    setQuantity(1);
    setActiveImage(null);
    if (viewedProductId) trackProductEvent('product_viewed', { productId: viewedProductId });
  }, [viewedProductId]);

  const relatedProducts = useMemo(() => {
    if (!product) {
      return [];
    }
    const sameCategory = catalogItems.filter(
      (item) => item.category === product.category && item.id !== product.id,
    );
    if (sameCategory.length >= 3) {
      return sameCategory.slice(0, 3);
    }
    const fallback = catalogItems.filter(
      (item) =>
        item.category !== product.category &&
        item.id !== product.id &&
        item.stock > 0,
    );
    return [...sameCategory, ...fallback].slice(0, 3);
  }, [catalogItems, product]);

  const hasOnlySameCategoryRelated = useMemo(() => {
    if (!product || relatedProducts.length === 0) {
      return true;
    }
    return relatedProducts.every((item) => item.category === product.category);
  }, [product, relatedProducts]);

  if (isLoading) {
    return <ProductDetailSkeleton />;
  }

  if (isNotFound || !product) {
    if (fetchError) {
      return (
        <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
          <div
            role="alert"
            className="flex flex-col items-center justify-center gap-4 rounded-[4px] border border-[#BA1A1A]/40 bg-[#FFDAD6]/40 px-6 py-12 text-center"
          >
            <AlertCircle className="size-8 text-[#93000A]" aria-hidden="true" />
            <div className="max-w-md space-y-2">
              <h1 className="font-serif text-2xl font-semibold text-[#1B1C1B]">
                No pudimos cargar el producto
              </h1>
              <p className="text-base leading-[1.5] text-[#424844]">
                {fetchError}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                onClick={() => setRetryCount((count) => count + 1)}
              >
                Reintentar
              </Button>
              <Button variant="outline" asChild>
                <Link to="/">Volver al catálogo</Link>
              </Button>
            </div>
          </div>
        </section>
      );
    }

    return (
      <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-5 rounded-[4px] border border-[#C2C8C2] bg-[#F5F3F1] px-6 py-14 text-center"
        >
          <div className="max-w-md space-y-2">
            <h1 className="font-serif text-3xl font-semibold text-[#1B1C1B]">
              Producto no encontrado
            </h1>
            <p className="text-base leading-[1.5] text-[#424844]">
              Producto no encontrado. Es posible que este artículo ya no esté disponible en nuestra colección.
            </p>
          </div>
          <Button asChild>
            <Link to="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Volver al catálogo</span>
            </Link>
          </Button>
        </div>
      </section>
    );
  }

  const availableToAdd = Math.max(0, product.stock - cartQty);
  const isOutOfStock = product.stock <= 0;
  const isAtStockLimit = !isOutOfStock && availableToAdd === 0;
  const isDisabled = isOutOfStock || isAtStockLimit;
  const effectiveQuantity =
    availableToAdd > 0 ? Math.min(Math.max(1, quantity), availableToAdd) : 1;

  const handleDecrement = () => {
    setQuantity((prev) => Math.max(1, prev - 1));
  };

  const handleIncrement = () => {
    setQuantity((prev) => Math.min(availableToAdd, prev + 1));
  };

  const handleAddToCart = () => {
    if (isDisabled) {
      return;
    }

    dispatch(
      addToCart({
        productId: product.id,
        quantity: effectiveQuantity,
        maxStock: product.stock,
      }),
    );

    setQuantity(1);

    toast.success(`${product.name} agregado al carrito`, {
      action: {
        label: 'Ver carrito',
        onClick: () => navigate('/cart'),
      },
    });
  };

  const handleCategoryClick = () => {
    dispatch(setCategoryFilter(product.category));
    void navigate(`/?category=${encodeURIComponent(product.category)}`);
  };

  const galleryPrimary = activeImage ?? product.imageUrl;
  const apothecarySceneUrl = '/images/hero-botanical-apothecary.jpg';

  return (
    <div>
      {/* Stitch Breadcrumb & Back Link Bar */}
      <div className="border-b bg-surface-panel">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <nav
            aria-label="Ruta de navegación"
            className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#424844]"
          >
            <Link
              to="/"
              className="rounded-[2px] transition-colors duration-150 hover:text-[#1B1C1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2"
            >
              Catálogo
            </Link>
            <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={handleCategoryClick}
              className="rounded-[2px] underline-offset-4 transition-colors duration-150 hover:text-[#192F23] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 cursor-pointer"
            >
              {product.category}
            </button>
            <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="font-semibold text-[#1B1C1B]" aria-current="page">
              {product.name}
            </span>
          </nav>

          <Link
            to="/"
            className="hidden items-center gap-1.5 text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:inline-flex"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Volver al listado</span>
          </Link>
        </div>
      </div>

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start lg:gap-12">
          <div className="min-w-0 space-y-4">
            <div className="aspect-[4/3] w-full overflow-hidden rounded-3xl border bg-surface-frame lg:aspect-square">
              <img
                src={galleryPrimary}
                alt={galleryPrimary === product.imageUrl ? product.name : 'Mesa de boticario natural Raíz Viva'}
                className="h-full w-full object-cover"
              />
            </div>

            {/* Stitch 3-tile gallery strip: product photo, apothecary scene, lot traceability tile */}
            <div className="grid grid-cols-[4.25rem_4.25rem_minmax(0,1fr)] gap-2 sm:grid-cols-3 sm:gap-4">
              <button
                type="button"
                onClick={() => setActiveImage(product.imageUrl)}
                aria-label="Vista principal del producto"
                aria-pressed={galleryPrimary === product.imageUrl}
                className={`aspect-square cursor-pointer overflow-hidden rounded-xl border bg-surface-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                  galleryPrimary === product.imageUrl ? 'border-primary ring-1 ring-primary' : 'hover:border-primary'
                }`}
              >
                <img
                  src={product.imageUrl}
                  alt={`Vista principal de ${product.name}`}
                  className="h-full w-full object-cover"
                />
              </button>

              <button
                type="button"
                onClick={() => setActiveImage(apothecarySceneUrl)}
                aria-label="Vista de boticario natural"
                aria-pressed={galleryPrimary === apothecarySceneUrl}
                className={`aspect-square cursor-pointer overflow-hidden rounded-xl border bg-surface-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                  galleryPrimary === apothecarySceneUrl ? 'border-primary ring-1 ring-primary' : 'hover:border-primary'
                }`}
              >
                <img
                  src={apothecarySceneUrl}
                  alt="Mesa de boticario natural Raíz Viva"
                  className="h-full w-full object-cover"
                />
              </button>

              <div className="flex min-w-0 flex-col justify-between gap-1 rounded-xl border bg-secondary p-2 text-primary sm:p-4">
                <span className="font-mono text-[10px] uppercase tracking-[0.05em] text-[#424844] sm:text-[11px] sm:tracking-[0.06em]">
                  Trazabilidad
                </span>
                <div className="min-w-0 space-y-0.5 sm:space-y-1">
                  <p className="break-all font-mono text-[11px] font-medium leading-tight text-[#1B1C1B] tabular-nums sm:text-xs">
                    {product.batchNumber}
                  </p>
                  <p className="text-[10px] leading-snug text-[#424844] sm:text-[11px]">
                    Pureza verificada
                  </p>
                </div>
              </div>
            </div>

            {product.certifications.length > 0 && (
              <div
                className="flex flex-wrap gap-2 pt-1"
                aria-label="Certificaciones del producto"
              >
                {product.certifications.map((cert) => (
                  <Badge key={cert} variant="secondary">
                    {cert}
                  </Badge>
                ))}
              </div>
            )}
          </div>

        <div className="flex min-w-0 flex-col gap-5 lg:gap-6">
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleCategoryClick}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-secondary px-4 text-left text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {product.category}
            </button>
            <h1 className="text-balance font-display text-3xl leading-tight tracking-tight text-primary sm:text-5xl">
              {product.name}
            </h1>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <StockBadge stock={product.stock} />
              <Badge
                variant="outline"
                className="max-w-full whitespace-normal break-words text-left font-normal normal-case leading-snug tracking-normal text-[#424844]"
              >
                {product.presentation}
              </Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-2xl border bg-surface-panel p-4">
            <p className="font-mono text-2xl font-semibold text-primary tabular-nums">
              {formatCOP(product.priceCents)}
            </p>
            <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
              IVA incluido
            </span>
          </div>

          <p className="text-base leading-[1.5] text-[#424844]">
            {product.description}
          </p>

          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div
                className="inline-flex w-fit items-center rounded-full border bg-card"
                role="group"
                aria-label="Seleccionar cantidad"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isDisabled || effectiveQuantity <= 1}
                  onClick={handleDecrement}
                  aria-label="Disminuir cantidad"
                  className="min-h-[44px] min-w-[44px] rounded-none"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </Button>
                <span
                  data-testid="detail-quantity-value"
                  aria-live="polite"
                  className="min-w-[44px] px-2 text-center font-mono text-base font-normal text-[#1B1C1B] tabular-nums"
                >
                  {isDisabled ? 0 : effectiveQuantity}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isDisabled || effectiveQuantity >= availableToAdd}
                  onClick={handleIncrement}
                  aria-label="Aumentar cantidad"
                  className="min-h-[44px] min-w-[44px] rounded-none"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </Button>
              </div>

              <Button
                type="button"
                size="lg"
                className="min-h-12 w-full flex-1 whitespace-normal"
                disabled={isDisabled}
                onClick={handleAddToCart}
              >
                <ShoppingBag className="size-4" aria-hidden="true" />
                <span>{isOutOfStock ? 'Agotado' : 'Agregar al carrito'}</span>
              </Button>
            </div>

            {!isOutOfStock && (isAtStockLimit || effectiveQuantity >= availableToAdd) && (
              <p className="text-xs text-[#424844]" role="status">
                Máximo disponible en inventario ({product.stock} uds.)
              </p>
            )}
          </div>

          <Accordion type="multiple" defaultValue={['ingredients']} className="mt-2">
            <AccordionItem value="ingredients">
              <AccordionTrigger>Ingredientes activos</AccordionTrigger>
              <AccordionContent>
                <p className="text-base leading-[1.5] text-[#424844]">
                  {product.activeIngredients}
                </p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="dosage">
              <AccordionTrigger>Dosis sugerida</AccordionTrigger>
              <AccordionContent>
                <p className="text-base leading-[1.5] text-[#424844]">
                  {product.dosage}
                </p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="traceability">
              <AccordionTrigger>Lote y trazabilidad</AccordionTrigger>
              <AccordionContent>
                <div className="space-y-1.5 text-sm text-[#424844]">
                  <p className="font-mono text-xs text-[#1B1C1B] tabular-nums">
                    Lote {product.batchNumber}
                  </p>
                  <p className="leading-[1.5]">
                    Cada lote es verificado en pureza botánica y envasado bajo estándares de conservación natural.
                  </p>
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
        </div>

        {relatedProducts.length > 0 && (
          <section
            aria-labelledby="related-products-heading"
            className="mt-12 border-t pt-8"
          >
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#424844]">
                  {product.category}
                </p>
                <h2
                  id="related-products-heading"
                  className="font-display text-2xl leading-tight text-primary sm:text-3xl"
                >
                  Productos relacionados
                </h2>
                <p className="text-sm text-[#424844]">
                  {hasOnlySameCategoryRelated
                    ? `Otras fórmulas botánicas de ${product.category}.`
                    : `Más fórmulas de ${product.category} y selección botánica complementaria.`}
                </p>
              </div>

              <button
                type="button"
                onClick={handleCategoryClick}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-[#192F23] underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#192F23] focus-visible:ring-offset-2 cursor-pointer"
              >
                <span>Ver todo en {product.category}</span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 min-[440px]:grid-cols-2 lg:grid-cols-3 lg:gap-6">
              {relatedProducts.map((related) => (
                <ProductCard key={related.id} product={related} />
              ))}
            </div>
          </section>
        )}
      </section>
    </div>
  );
}
