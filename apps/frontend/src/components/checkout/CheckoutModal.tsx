import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Lock, ShoppingBag, X } from 'lucide-react';
import {
  TransactionStatus,
  type AcceptanceTokensDto,
  type CheckoutResultDto,
  type CreateCheckoutRequestDto,
  type CustomerInputDto,
  type DeliveryInputDto,
} from '@raiz-viva/shared';
import {
  extractCompensationPending,
  getAcceptanceTokens,
  getTransactionStatus,
  submitCheckout,
} from '@/api/checkout.api';
import {
  CardTokenizationError,
  tokenizeCard,
} from '@/api/payment-tokenization.api';
import { CheckoutProgressBar } from '@/components/checkout/CheckoutProgressBar';
import { CheckoutStepDeliveryCard } from '@/components/checkout/CheckoutStepDeliveryCard';
import {
  CheckoutStepResult,
  type CheckoutOutcomeViewState,
} from '@/components/checkout/CheckoutStepResult';
import { CheckoutStepSummaryBackdrop } from '@/components/checkout/CheckoutStepSummaryBackdrop';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { ApiError } from '@/lib/api-client';
import {
  parseAndValidateExpiry,
  stripCardDigits,
  type CardBrand,
  type EphemeralCardFormState,
} from '@/lib/card-validation';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  clearCart,
  selectCartPricing,
  selectHydratedCartItems,
} from '@/store/slices/cart.slice';
import { fetchCatalog } from '@/store/slices/catalog.slice';
import {
  clearCheckout,
  closeCheckout,
  rotateIdempotencyKey,
  selectActiveTransactionId,
  selectCheckoutCustomer,
  selectCheckoutDelivery,
  selectCheckoutIdempotencyKey,
  selectCheckoutInstallments,
  selectCheckoutMaskedCard,
  selectCheckoutStep,
  selectIsCheckoutOpen,
  setActiveTransactionId,
  setCheckoutStep,
  setInstallments,
  setLastCheckoutResult,
  setMaskedCard,
  updateCustomerDraft,
  updateDeliveryDraft,
} from '@/store/slices/checkout.slice';

const EMPTY_CARD_FORM: EphemeralCardFormState = {
  number: '',
  cardHolder: '',
  expiry: '',
  cvc: '',
};

interface AcceptanceLoadState {
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  tokens: AcceptanceTokensDto | null;
  error: string | null;
}

const INITIAL_ACCEPTANCE_STATE: AcceptanceLoadState = {
  status: 'idle',
  tokens: null,
  error: null,
};

interface PendingSubmissionRecord {
  idempotencyKey: string;
  payload: CreateCheckoutRequestDto;
}

const POLL_INTERVAL_MS = 5_000;
const MAX_AUTO_POLL_ATTEMPTS = 6;

export function CheckoutModal() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const isOpen = useAppSelector(selectIsCheckoutOpen);
  const step = useAppSelector(selectCheckoutStep);
  const customer = useAppSelector(selectCheckoutCustomer);
  const delivery = useAppSelector(selectCheckoutDelivery);
  const installments = useAppSelector(selectCheckoutInstallments);
  const maskedCard = useAppSelector(selectCheckoutMaskedCard);
  const idempotencyKey = useAppSelector(selectCheckoutIdempotencyKey);
  const activeTransactionId = useAppSelector(selectActiveTransactionId);

  const hydratedItems = useAppSelector(selectHydratedCartItems);
  const pricing = useAppSelector(selectCartPricing);

  // Ephemeral PCI-isolated local state — NEVER dispatched to Redux or persisted to localStorage
  const [cardForm, setCardForm] =
    useState<EphemeralCardFormState>(EMPTY_CARD_FORM);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPersonalData, setAcceptedPersonalData] = useState(false);
  const [acceptanceState, setAcceptanceState] = useState<AcceptanceLoadState>(
    INITIAL_ACCEPTANCE_STATE,
  );
  const [outcomeView, setOutcomeView] =
    useState<CheckoutOutcomeViewState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isProcessingRef = useRef(false);
  const pendingSubmissionRef = useRef<PendingSubmissionRecord | null>(null);
  const hasSubmittedCurrentKeyRef = useRef(false);
  const autoPollCountRef = useRef(0);
  const reconciledTxIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const wipeEphemeralCardState = useCallback(() => {
    setCardForm(EMPTY_CARD_FORM);
    setAcceptedTerms(false);
    setAcceptedPersonalData(false);
    pendingSubmissionRef.current = null;
    hasSubmittedCurrentKeyRef.current = false;
  }, []);

  const invalidateSubmittedAttemptOnEdit = useCallback(() => {
    if (
      hasSubmittedCurrentKeyRef.current ||
      pendingSubmissionRef.current !== null
    ) {
      pendingSubmissionRef.current = null;
      hasSubmittedCurrentKeyRef.current = false;
      dispatch(rotateIdempotencyKey());
    }
  }, [dispatch]);

  const loadAcceptanceTokens = useCallback(async () => {
    setAcceptanceState({ status: 'loading', tokens: null, error: null });
    try {
      const tokens = await getAcceptanceTokens();
      if (!mountedRef.current) {
        return;
      }
      setAcceptanceState({ status: 'succeeded', tokens, error: null });
    } catch {
      if (!mountedRef.current) {
        return;
      }
      setAcceptanceState({
        status: 'failed',
        tokens: null,
        error:
          'No pudimos cargar los términos legales en este momento. Intenta nuevamente.',
      });
    }
  }, []);

  // Lazy-fetch Habeas Data acceptance tokens when Step 1 opens
  useEffect(() => {
    if (isOpen && step === 1 && acceptanceState.status === 'idle') {
      void loadAcceptanceTokens();
    }
  }, [isOpen, step, acceptanceState.status, loadAcceptanceTokens]);

  const applyCheckoutResult = useCallback(
    (result: CheckoutResultDto) => {
      if (!mountedRef.current) {
        return;
      }

      if (result.status === TransactionStatus.APPROVED) {
        const capturedMaskedCard = maskedCard;
        setOutcomeView({
          kind: 'approved',
          result,
          maskedCard: capturedMaskedCard,
        });
        dispatch(setLastCheckoutResult(result));
        dispatch(clearCart());
        dispatch(clearCheckout({ keepOpenAtStep3: true }));
        void dispatch(fetchCatalog());
        wipeEphemeralCardState();
        return;
      }

      if (result.status === TransactionStatus.PENDING) {
        reconciledTxIdRef.current = result.transactionId;
        dispatch(setActiveTransactionId(result.transactionId));
        dispatch(setLastCheckoutResult(result));
        setOutcomeView({
          kind: 'pending',
          result,
          transactionId: result.transactionId,
          isChecking: false,
        });
        return;
      }

      // DECLINED, VOIDED, or ERROR — keep cart and customer/delivery intact
      dispatch(setActiveTransactionId(null));
      dispatch(setLastCheckoutResult(result));
      setOutcomeView({
        kind: 'failed',
        status: result.status,
        message: result.statusMessage ?? 'No pudimos aprobar tu pago.',
        reference: result.reference,
      });
    },
    [dispatch, maskedCard, wipeEphemeralCardState],
  );

  const handleCheckoutApiError = useCallback(
    async (error: unknown, hadTransportReplay: boolean) => {
      if (!mountedRef.current) {
        return;
      }

      if (error instanceof ApiError && error.status === 409) {
        const compensation = extractCompensationPending(error.details);
        if (compensation) {
          let reference = compensation.transactionId;
          try {
            const tx = await getTransactionStatus(compensation.transactionId);
            if (tx.reference) {
              reference = tx.reference;
            }
          } catch {
            // Fall back to transactionId if reconciliation fetch fails
          }
          if (!mountedRef.current) {
            return;
          }
          dispatch(clearCheckout({ keepOpenAtStep3: true }));
          void dispatch(fetchCatalog());
          wipeEphemeralCardState();
          setOutcomeView({ kind: 'compensation_pending', reference });
          return;
        }

        if (error.code === 'INSUFFICIENT_STOCK') {
          dispatch(setActiveTransactionId(null));
          void dispatch(fetchCatalog());
          setOutcomeView({
            kind: 'insufficient_stock',
            message: error.message,
          });
          return;
        }

        // IDEMPOTENCY_CONFLICT or other 409 conflict
        dispatch(rotateIdempotencyKey());
        dispatch(setActiveTransactionId(null));
        pendingSubmissionRef.current = null;
        hasSubmittedCurrentKeyRef.current = false;
        setOutcomeView({
          kind: 'failed',
          status: 'ERROR',
          message:
            error.message ||
            'No pudimos procesar esta solicitud. Intenta nuevamente.',
        });
        return;
      }

      if (error instanceof CardTokenizationError) {
        setOutcomeView({
          kind: 'failed',
          status: 'ERROR',
          message: error.message,
        });
        return;
      }

      if (error instanceof ApiError) {
        setOutcomeView({
          kind: 'failed',
          status: 'ERROR',
          message: error.message || 'No pudimos aprobar tu pago.',
        });
        return;
      }

      setOutcomeView({
        kind: 'failed',
        status: 'ERROR',
        message:
          'Tuvimos un problema de conexión al procesar tu pago. Verifica tu conexión o intenta nuevamente.',
        canRetrySameAttempt: hadTransportReplay,
      });
    },
    [dispatch, wipeEphemeralCardState],
  );

  // Reload recovery: if mounted/opened at Step 3 with persisted activeTransactionId, query authoritative status
  useEffect(() => {
    if (!isOpen || !activeTransactionId) {
      reconciledTxIdRef.current = null;
      return;
    }
    if (step !== 3 || reconciledTxIdRef.current === activeTransactionId) {
      return;
    }

    let cancelled = false;
    reconciledTxIdRef.current = activeTransactionId;
    autoPollCountRef.current = 0;

    setOutcomeView({
      kind: 'pending',
      result: null,
      transactionId: activeTransactionId,
      isChecking: true,
    });

    void (async () => {
      try {
        const result = await getTransactionStatus(activeTransactionId);
        if (!cancelled) {
          applyCheckoutResult(result);
        }
      } catch (error) {
        if (!cancelled) {
          await handleCheckoutApiError(error, false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    step,
    activeTransactionId,
    applyCheckoutResult,
    handleCheckoutApiError,
  ]);

  const checkPendingTransactionStatus = useCallback(async () => {
    const targetId =
      activeTransactionId ??
      (outcomeView?.kind === 'pending' ? outcomeView.transactionId : null);
    if (!targetId) {
      return;
    }

    setOutcomeView((prev) =>
      prev && prev.kind === 'pending'
        ? { ...prev, isChecking: true }
        : {
            kind: 'pending',
            result: null,
            transactionId: targetId,
            isChecking: true,
          },
    );

    try {
      const result = await getTransactionStatus(targetId);
      applyCheckoutResult(result);
    } catch (error) {
      await handleCheckoutApiError(error, false);
    }
  }, [
    activeTransactionId,
    outcomeView,
    applyCheckoutResult,
    handleCheckoutApiError,
  ]);

  // Bounded background polling while in PENDING state (5s interval, max 6 checks per modal open)
  useEffect(() => {
    if (
      !isOpen ||
      step !== 3 ||
      outcomeView?.kind !== 'pending' ||
      outcomeView.isChecking
    ) {
      return;
    }

    if (autoPollCountRef.current >= MAX_AUTO_POLL_ATTEMPTS) {
      return;
    }

    const timer = window.setTimeout(() => {
      autoPollCountRef.current += 1;
      void checkPendingTransactionStatus();
    }, POLL_INTERVAL_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, step, outcomeView, checkPendingTransactionStatus]);

  // Reset poll counter when modal closes
  useEffect(() => {
    if (!isOpen) {
      autoPollCountRef.current = 0;
    }
  }, [isOpen]);

  const handleCustomerChange = useCallback(
    (patch: Partial<CustomerInputDto>) => {
      invalidateSubmittedAttemptOnEdit();
      dispatch(updateCustomerDraft(patch));
    },
    [dispatch, invalidateSubmittedAttemptOnEdit],
  );

  const handleDeliveryChange = useCallback(
    (patch: Partial<DeliveryInputDto>) => {
      invalidateSubmittedAttemptOnEdit();
      dispatch(updateDeliveryDraft(patch));
    },
    [dispatch, invalidateSubmittedAttemptOnEdit],
  );

  const handleInstallmentsChange = useCallback(
    (nextInstallments: number) => {
      invalidateSubmittedAttemptOnEdit();
      dispatch(setInstallments(nextInstallments));
    },
    [dispatch, invalidateSubmittedAttemptOnEdit],
  );

  const handleCardChange = useCallback(
    (patch: Partial<EphemeralCardFormState>) => {
      invalidateSubmittedAttemptOnEdit();
      setCardForm((prev) => ({ ...prev, ...patch }));
    },
    [invalidateSubmittedAttemptOnEdit],
  );

  const handleStep1Continue = useCallback(
    (masked: { brand: CardBrand; last4: string }) => {
      dispatch(setMaskedCard(masked));
      dispatch(setCheckoutStep(2));
    },
    [dispatch],
  );

  const handleEditDetails = useCallback(() => {
    invalidateSubmittedAttemptOnEdit();
    setOutcomeView(null);
    dispatch(setCheckoutStep(1));
  }, [dispatch, invalidateSubmittedAttemptOnEdit]);

  const handleConfirmPay = useCallback(async () => {
    if (isProcessingRef.current) {
      return;
    }

    const tokens = acceptanceState.tokens;
    if (!tokens) {
      dispatch(setCheckoutStep(1));
      return;
    }

    const expiryCheck = parseAndValidateExpiry(cardForm.expiry);
    if (!expiryCheck.valid || !expiryCheck.expMonth || !expiryCheck.expYear) {
      dispatch(setCheckoutStep(1));
      return;
    }

    isProcessingRef.current = true;
    setIsSubmitting(true);
    dispatch(setCheckoutStep(3));
    setOutcomeView({ kind: 'processing' });

    try {
      const tokenResult = await tokenizeCard({
        number: stripCardDigits(cardForm.number),
        cvc: cardForm.cvc.trim(),
        expMonth: expiryCheck.expMonth,
        expYear: expiryCheck.expYear,
        cardHolder: cardForm.cardHolder.trim(),
      });

      const trimmedPostalCode = delivery.postalCode?.trim();
      const trimmedNotes = delivery.notes?.trim();

      const payload: CreateCheckoutRequestDto = {
        items: hydratedItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
        customer: {
          fullName: customer.fullName.trim(),
          email: customer.email.trim(),
          phone: customer.phone.trim(),
        },
        delivery: {
          address: delivery.address.trim(),
          city: delivery.city.trim(),
          department: delivery.department.trim(),
          ...(trimmedPostalCode ? { postalCode: trimmedPostalCode } : {}),
          ...(trimmedNotes ? { notes: trimmedNotes } : {}),
        },
        cardToken: tokenResult.token,
        installments,
        acceptanceToken: tokens.acceptanceToken,
        acceptPersonalAuth: tokens.personalDataAuthToken,
      };

      pendingSubmissionRef.current = { idempotencyKey, payload };
      hasSubmittedCurrentKeyRef.current = true;

      const result = await submitCheckout(payload, idempotencyKey);
      pendingSubmissionRef.current = null;
      applyCheckoutResult(result);
    } catch (error) {
      await handleCheckoutApiError(error, pendingSubmissionRef.current !== null);
    } finally {
      isProcessingRef.current = false;
      if (mountedRef.current) {
        setIsSubmitting(false);
      }
    }
  }, [
    acceptanceState.tokens,
    cardForm,
    customer,
    delivery,
    hydratedItems,
    idempotencyKey,
    installments,
    dispatch,
    applyCheckoutResult,
    handleCheckoutApiError,
  ]);

  const handleRetrySameAttempt = useCallback(async () => {
    const pending = pendingSubmissionRef.current;
    if (!pending || isProcessingRef.current) {
      return;
    }

    isProcessingRef.current = true;
    setIsSubmitting(true);
    setOutcomeView({ kind: 'processing' });

    try {
      const result = await submitCheckout(
        pending.payload,
        pending.idempotencyKey,
      );
      pendingSubmissionRef.current = null;
      applyCheckoutResult(result);
    } catch (error) {
      await handleCheckoutApiError(error, true);
    } finally {
      isProcessingRef.current = false;
      if (mountedRef.current) {
        setIsSubmitting(false);
      }
    }
  }, [applyCheckoutResult, handleCheckoutApiError]);

  const isProcessing = outcomeView?.kind === 'processing';

  const handleCloseModal = useCallback(() => {
    if (isProcessing) {
      return;
    }
    if (
      outcomeView?.kind === 'approved' ||
      outcomeView?.kind === 'compensation_pending'
    ) {
      dispatch(clearCheckout());
      setOutcomeView(null);
      wipeEphemeralCardState();
      return;
    }
    wipeEphemeralCardState();
    setOutcomeView(null);
    dispatch(closeCheckout());
  }, [dispatch, isProcessing, outcomeView?.kind, wipeEphemeralCardState]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        handleCloseModal();
      }
    },
    [handleCloseModal],
  );

  const handleBackToCatalog = useCallback(() => {
    dispatch(clearCheckout());
    setOutcomeView(null);
    wipeEphemeralCardState();
    navigate('/');
  }, [dispatch, navigate, wipeEphemeralCardState]);

  const handleKeepShopping = useCallback(() => {
    wipeEphemeralCardState();
    setOutcomeView(null);
    dispatch(closeCheckout());
  }, [dispatch, wipeEphemeralCardState]);

  const handleTryAnotherCard = useCallback(() => {
    wipeEphemeralCardState();
    dispatch(rotateIdempotencyKey());
    dispatch(setCheckoutStep(1));
    setOutcomeView(null);
  }, [dispatch, wipeEphemeralCardState]);

  const handleBackToCart = useCallback(() => {
    wipeEphemeralCardState();
    setOutcomeView(null);
    dispatch(closeCheckout());
    navigate('/cart');
  }, [dispatch, navigate, wipeEphemeralCardState]);

  const handleReviewCart = useCallback(() => {
    wipeEphemeralCardState();
    setOutcomeView(null);
    dispatch(closeCheckout());
    navigate('/cart');
  }, [dispatch, navigate, wipeEphemeralCardState]);

  const handleEmptyExploreCatalog = useCallback(() => {
    wipeEphemeralCardState();
    setOutcomeView(null);
    dispatch(closeCheckout());
    navigate('/');
  }, [dispatch, navigate, wipeEphemeralCardState]);

  const dialogRef = useRef<HTMLDivElement>(null);
  const stepContentRef = useRef<HTMLDivElement>(null);
  const previousStepRef = useRef(step);

  useEffect(() => {
    const previousStep = previousStepRef.current;
    previousStepRef.current = step;
    if (isOpen && step !== previousStep) {
      dialogRef.current?.scrollTo?.({ top: 0, behavior: 'instant' });
      stepContentRef.current?.focus({ preventScroll: true });
    }
  }, [isOpen, step]);

  const showEmptyCartGuard =
    step !== 3 &&
    hydratedItems.length === 0 &&
    !activeTransactionId &&
    outcomeView === null;

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        ref={dialogRef}
        showCloseButton={false}
        onInteractOutside={(event) => {
          if (isProcessing) {
            event.preventDefault();
          }
        }}
        onEscapeKeyDown={(event) => {
          if (isProcessing) {
            event.preventDefault();
          }
        }}
        className="block h-dvh w-full max-w-full overflow-y-auto overscroll-contain scroll-pt-20 rounded-none border-0 bg-background p-0 lg:h-auto lg:max-h-[92dvh] lg:w-[calc(100%-2rem)] lg:max-w-6xl lg:rounded-3xl lg:border"
      >
        <DialogTitle className="sr-only">Checkout Raíz Viva</DialogTitle>
        <DialogDescription className="sr-only">
          Flujo de pago con tarjeta de crédito en 3 pasos
        </DialogDescription>

        <header className="sticky top-0 z-20 grid h-14 grid-cols-[1fr_auto_1fr] items-center gap-1 border-b bg-card px-3 sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center">
            {step === 1 && (
              <Button
                type="button"
                variant="ghost"
                onClick={handleCloseModal}
                className="min-h-[44px] min-w-[44px] gap-1.5 px-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#192F23] hover:bg-[#F5F3F1]"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Volver al carrito</span>
                <span className="sr-only sm:hidden">Volver al carrito</span>
              </Button>
            )}

            {step === 2 && (
              <Button
                type="button"
                variant="ghost"
                disabled={isSubmitting}
                onClick={handleEditDetails}
                className="min-h-[44px] min-w-[44px] gap-1.5 px-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#192F23] hover:bg-[#F5F3F1]"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">
                  Editar entrega y tarjeta
                </span>
                <span className="sr-only sm:hidden">
                  Editar entrega y tarjeta
                </span>
              </Button>
            )}

            {step === 3 &&
              outcomeView?.kind !== 'processing' &&
              outcomeView?.kind !== 'approved' && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleCloseModal}
                  aria-label="Cerrar checkout"
                  className="min-h-[44px] min-w-[44px] gap-1.5 px-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#192F23] hover:bg-[#F5F3F1]"
                >
                  <X className="size-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Cerrar</span>
                </Button>
              )}

            {step === 3 &&
              (outcomeView?.kind === 'processing' ||
                outcomeView?.kind === 'approved') && (
                <div className="w-11 sm:w-28" aria-hidden="true" />
              )}
          </div>

          <span className="font-display text-xl tracking-tight text-primary sm:text-2xl">raíz viva</span>

          <div
            className="flex items-center justify-self-end gap-1.5 rounded-full bg-secondary px-2.5 py-2 text-xs font-semibold text-primary"
            aria-label="Pago cifrado TLS"
          >
            <Lock
              className="size-4 shrink-0 text-[#192F23]"
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Pago cifrado TLS</span>
          </div>
        </header>

        <CheckoutProgressBar currentStep={step} />

        <div ref={stepContentRef} tabIndex={-1} className="min-w-0 focus:outline-none">
          {showEmptyCartGuard ? (
            <div className="px-4 py-10 sm:px-6">
              <div className="mx-auto flex max-w-lg flex-col items-center rounded-3xl border bg-card px-6 py-12 text-center">
                <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[#F5F3F1] text-[#192F23]">
                  <ShoppingBag className="size-6" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-2xl font-semibold text-[#1B1C1B]">
                  Tu carrito está vacío
                </h2>
                <p className="mt-2 max-w-md text-base leading-[1.5] text-[#424844]">
                  Agrega productos naturales a tu carrito antes de continuar con
                  el pago.
                </p>
                <Button
                  type="button"
                  size="lg"
                  onClick={handleEmptyExploreCatalog}
                  className="mt-6 min-h-[48px] bg-[#192F23] text-white hover:bg-[#2F4538]"
                >
                  Explorar catálogo
                </Button>
              </div>
            </div>
          ) : step === 1 ? (
            <CheckoutStepDeliveryCard
              customer={customer}
              delivery={delivery}
              installments={installments}
              onCustomerChange={handleCustomerChange}
              onDeliveryChange={handleDeliveryChange}
              onInstallmentsChange={handleInstallmentsChange}
              card={cardForm}
              onCardChange={handleCardChange}
              acceptanceState={acceptanceState}
              onRetryAcceptance={() => {
                void loadAcceptanceTokens();
              }}
              acceptedTerms={acceptedTerms}
              acceptedPersonalData={acceptedPersonalData}
              onAcceptedTermsChange={setAcceptedTerms}
              onAcceptedPersonalDataChange={setAcceptedPersonalData}
              items={hydratedItems}
              pricing={pricing}
              onContinue={handleStep1Continue}
            />
          ) : step === 2 ? (
            <CheckoutStepSummaryBackdrop
              items={hydratedItems}
              pricing={pricing}
              customer={customer}
              delivery={delivery}
              maskedCard={maskedCard}
              installments={installments}
              isSubmitting={isSubmitting}
              onEditDetails={handleEditDetails}
              onConfirmPay={() => {
                void handleConfirmPay();
              }}
            />
          ) : (
            <CheckoutStepResult
              state={outcomeView ?? { kind: 'processing' }}
              onBackToCatalog={handleBackToCatalog}
              onVerifyStatus={() => {
                void checkPendingTransactionStatus();
              }}
              onKeepShopping={handleKeepShopping}
              onTryAnotherCard={handleTryAnotherCard}
              onRetrySameAttempt={() => {
                void handleRetrySameAttempt();
              }}
              onBackToCart={handleBackToCart}
              onReviewCart={handleReviewCart}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
