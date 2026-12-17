import {
  createAsyncThunk,
  createSelector,
  createSlice,
  type PayloadAction,
} from '@reduxjs/toolkit';
import type { ProductCategory, ProductDto } from '@raiz-viva/shared';
import { fetchProducts, type CatalogSortOrder } from '@/api/products.api';

export type { CatalogSortOrder };

export type CatalogStatus = 'idle' | 'loading' | 'succeeded' | 'failed';

export interface CatalogFilters {
  q: string;
  category: ProductCategory | null;
  certification: string | null;
  sort: CatalogSortOrder;
}

export interface CatalogState {
  items: ProductDto[];
  status: CatalogStatus;
  error: string | null;
  filters: CatalogFilters;
}

const initialFilters: CatalogFilters = {
  q: '',
  category: null,
  certification: null,
  sort: 'featured',
};

const initialState: CatalogState = {
  items: [],
  status: 'idle',
  error: null,
  filters: { ...initialFilters },
};

export const fetchCatalog = createAsyncThunk<
  ProductDto[],
  void,
  { state: CatalogRootSlice; rejectValue: string }
>(
  'catalog/fetchCatalog',
  async (_, { rejectWithValue }) => {
    try {
      const response = await fetchProducts();
      return response.items;
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'No pudimos cargar el catálogo en este momento.';
      return rejectWithValue(message);
    }
  },
  {
    condition: (_, { getState }) => {
      const { status } = getState().catalog;
      return status !== 'loading';
    },
  },
);

export const catalogSlice = createSlice({
  name: 'catalog',
  initialState,
  reducers: {
    setSearchQuery(state, action: PayloadAction<string>) {
      state.filters.q = action.payload;
    },
    setCategoryFilter(state, action: PayloadAction<ProductCategory | null>) {
      state.filters.category = action.payload;
    },
    setCertificationFilter(state, action: PayloadAction<string | null>) {
      state.filters.certification = action.payload;
    },
    setSortOrder(state, action: PayloadAction<CatalogSortOrder>) {
      state.filters.sort = action.payload;
    },
    resetFilters(state) {
      state.filters = { ...initialFilters };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCatalog.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchCatalog.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items = action.payload;
        state.error = null;
      })
      .addCase(fetchCatalog.rejected, (state, action) => {
        state.status = 'failed';
        state.error =
          action.payload ??
          action.error.message ??
          'No pudimos cargar el catálogo en este momento.';
      });
  },
});

export const {
  setSearchQuery,
  setCategoryFilter,
  setCertificationFilter,
  setSortOrder,
  resetFilters,
} = catalogSlice.actions;

export const catalogReducer = catalogSlice.reducer;

interface CatalogRootSlice {
  catalog: CatalogState;
}

export const selectCatalogItems = (state: CatalogRootSlice): ProductDto[] =>
  state.catalog.items;

export const selectCatalogStatus = (state: CatalogRootSlice): CatalogStatus =>
  state.catalog.status;

export const selectCatalogError = (state: CatalogRootSlice): string | null =>
  state.catalog.error;

export const selectCatalogFilters = (state: CatalogRootSlice): CatalogFilters =>
  state.catalog.filters;

export const selectHasActiveFilters = createSelector(
  [selectCatalogFilters],
  (filters): boolean =>
    filters.q.trim().length > 0 ||
    filters.category !== null ||
    filters.certification !== null ||
    filters.sort !== 'featured',
);

export const selectAvailableCertifications = createSelector(
  [selectCatalogItems],
  (items): string[] => {
    const unique = new Set<string>();
    for (const product of items) {
      for (const cert of product.certifications) {
        if (cert.trim().length > 0) {
          unique.add(cert);
        }
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'es'));
  },
);

export const selectFilteredProducts = createSelector(
  [selectCatalogItems, selectCatalogFilters],
  (items, filters): ProductDto[] => {
    const normalizedQuery = filters.q.trim().toLowerCase();

    const filtered = items.filter((product) => {
      if (filters.category !== null && product.category !== filters.category) {
        return false;
      }

      if (
        filters.certification !== null &&
        !product.certifications.includes(filters.certification)
      ) {
        return false;
      }

      if (normalizedQuery.length > 0) {
        const searchable = [
          product.name,
          product.description,
          product.activeIngredients,
        ]
          .join(' ')
          .toLowerCase();
        if (!searchable.includes(normalizedQuery)) {
          return false;
        }
      }

      return true;
    });

    if (filters.sort === 'price_asc') {
      return [...filtered].sort((a, b) => a.priceCents - b.priceCents);
    }

    if (filters.sort === 'price_desc') {
      return [...filtered].sort((a, b) => b.priceCents - a.priceCents);
    }

    return filtered;
  },
);

export const selectProductByIdOrSlug = createSelector(
  [selectCatalogItems, (_state: CatalogRootSlice, idOrSlug: string) => idOrSlug],
  (items, idOrSlug): ProductDto | undefined =>
    items.find((product) => product.id === idOrSlug || product.slug === idOrSlug),
);
