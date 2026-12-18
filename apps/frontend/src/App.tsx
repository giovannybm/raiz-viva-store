import { lazy, Suspense, useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { CartPage } from '@/pages/CartPage';
import { CatalogPage } from '@/pages/CatalogPage';
import { ProductDetailPage } from '@/pages/ProductDetailPage';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { selectCartAdjustmentNotices } from '@/store/slices/cart.slice';
import { fetchCatalog, selectCatalogStatus } from '@/store/slices/catalog.slice';
import { selectIsCheckoutOpen } from '@/store/slices/checkout.slice';

const CheckoutModal = lazy(() =>
  import('@/components/checkout/CheckoutModal').then((m) => ({ default: m.CheckoutModal })),
);

export function App() {
  const dispatch = useAppDispatch();
  const { pathname } = useLocation();
  const catalogStatus = useAppSelector(selectCatalogStatus);
  const adjustmentNotices = useAppSelector(selectCartAdjustmentNotices);
  const isCheckoutOpen = useAppSelector(selectIsCheckoutOpen);
  const shownNoticeIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);

  useEffect(() => {
    if (catalogStatus === 'idle') {
      void dispatch(fetchCatalog());
    }
  }, [dispatch, catalogStatus]);

  useEffect(() => {
    for (const notice of adjustmentNotices) {
      if (!shownNoticeIdsRef.current.has(notice.id)) {
        shownNoticeIdsRef.current.add(notice.id);
        toast.warning(notice.message);
      }
    }
  }, [adjustmentNotices]);

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<CatalogPage />} />
        <Route path="/products/:idOrSlug" element={<ProductDetailPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {isCheckoutOpen ? (
        <Suspense fallback={null}>
          <CheckoutModal />
        </Suspense>
      ) : null}
    </AppShell>
  );
}
