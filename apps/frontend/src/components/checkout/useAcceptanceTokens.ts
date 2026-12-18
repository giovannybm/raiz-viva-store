import { useCallback, useEffect, useRef, useState } from 'react';
import type { AcceptanceTokensDto } from '@raiz-viva/shared';
import { getAcceptanceTokens } from '@/api/checkout.api';

export interface AcceptanceLoadState {
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  tokens: AcceptanceTokensDto | null;
  error: string | null;
}

const INITIAL_ACCEPTANCE_STATE: AcceptanceLoadState = {
  status: 'idle',
  tokens: null,
  error: null,
};

export function useAcceptanceTokens(shouldLoad: boolean) {
  const [acceptanceState, setAcceptanceState] = useState<AcceptanceLoadState>(
    INITIAL_ACCEPTANCE_STATE,
  );
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadAcceptanceTokens = useCallback(async () => {
    setAcceptanceState({ status: 'loading', tokens: null, error: null });
    try {
      const tokens = await getAcceptanceTokens();
      if (!mountedRef.current) return;
      setAcceptanceState({ status: 'succeeded', tokens, error: null });
    } catch {
      if (!mountedRef.current) return;
      setAcceptanceState({
        status: 'failed',
        tokens: null,
        error:
          'No pudimos cargar los términos legales en este momento. Intenta nuevamente.',
      });
    }
  }, []);

  useEffect(() => {
    if (shouldLoad && acceptanceState.status === 'idle') {
      void loadAcceptanceTokens();
    }
  }, [shouldLoad, acceptanceState.status, loadAcceptanceTokens]);

  return { acceptanceState, loadAcceptanceTokens };
}
