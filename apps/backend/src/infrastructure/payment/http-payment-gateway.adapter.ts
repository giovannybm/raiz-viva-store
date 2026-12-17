import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TransactionStatus, type AcceptanceTokensDto } from '@raiz-viva/shared';
import {
  BudgetExpiredError,
  defaultBackoffClock,
  remainingBudgetMs,
  retryWithExponentialBackoff,
  type BackoffClock,
} from '../../application/common/exponential-backoff';
import {
  GatewayTimeoutError,
  PaymentFailedError,
  PaymentGatewayUnavailableError,
} from '../../domain/errors/domain.error';
import type {
  CreateGatewayCardTransactionInput,
  GatewayReadBudget,
  PaymentGatewayPort,
  PaymentGatewayStatusResult,
} from '../../domain/ports/payment-gateway.port';
import type {
  GatewayMerchantResponse,
  GatewayTransactionPayload,
  GatewayTransactionResponse,
} from './payment-gateway.types';

const statuses: ReadonlySet<string> = new Set(Object.values(TransactionStatus));
const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

type Endpoint = '/merchants/:publicKey' | '/transactions/:id' | '/transactions';

class GatewayHttpFailure extends Error {
  constructor(readonly status: number) {
    super('Unexpected payment gateway HTTP status');
  }
}

class GatewayTransportFailure extends Error {
  constructor() {
    super('Payment gateway transport failure');
  }
}

@Injectable()
export class HttpPaymentGatewayAdapter implements PaymentGatewayPort {
  private readonly logger = new Logger(HttpPaymentGatewayAdapter.name);

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly fetchImpl: typeof fetch = fetch,
    @Optional() private readonly clock: BackoffClock = defaultBackoffClock,
  ) {}

  async getAcceptanceTokens(): Promise<AcceptanceTokensDto> {
    const { baseUrl, publicKey } = this.getConfig();
    const response = await this.request<GatewayMerchantResponse>(
      `${baseUrl}/merchants/${this.pathSegment(publicKey)}`, '/merchants/:publicKey',
      { method: 'GET' },
    );
    const acceptance = response?.data?.presigned_acceptance;
    const personal = response?.data?.presigned_personal_data_auth;
    if (!isNonEmptyString(acceptance?.acceptance_token) || !isNonEmptyString(acceptance?.permalink) ||
        !isNonEmptyString(personal?.acceptance_token) || !isNonEmptyString(personal?.permalink)) {
      throw new PaymentGatewayUnavailableError();
    }
    return {
      acceptanceToken: acceptance.acceptance_token,
      acceptancePermalink: acceptance.permalink,
      personalDataAuthToken: personal.acceptance_token,
      personalDataAuthPermalink: personal.permalink,
    };
  }

  async getTransactionStatus(
    gatewayTransactionId: string,
    budget?: GatewayReadBudget,
  ): Promise<PaymentGatewayStatusResult> {
    const { baseUrl, privateKey } = this.getConfig();
    const response = await this.request<GatewayTransactionResponse>(
      `${baseUrl}/transactions/${this.pathSegment(gatewayTransactionId)}`, '/transactions/:id',
      { method: 'GET', headers: { Authorization: `Bearer ${privateKey}` } },
      undefined,
      budget,
    );
    return this.mapTransaction(response);
  }

  async createCardTransaction(input: CreateGatewayCardTransactionInput): Promise<PaymentGatewayStatusResult> {
    const { baseUrl, privateKey } = this.getConfig();
    const address = input.shippingAddress;
    const payload: GatewayTransactionPayload = {
      acceptance_token: input.acceptanceToken,
      accept_personal_auth: input.acceptPersonalAuth,
      amount_in_cents: input.amountInCents,
      currency: input.currency,
      customer_email: input.customerEmail,
      reference: input.reference,
      signature: input.integritySignature,
      payment_method: { type: 'CARD', token: input.cardToken, installments: input.installments },
      customer_data: { full_name: input.customerFullName, phone_number: input.customerPhone },
      shipping_address: {
        address_line_1: address.addressLine1,
        city: address.city,
        region: address.department,
        country: address.country,
        phone_number: address.phoneNumber,
        postal_code: address.postalCode,
      },
    };
    const reference = /^[\w-]{1,80}$/.test(input.reference) &&
      ![privateKey, input.cardToken, input.acceptanceToken, input.acceptPersonalAuth, input.integritySignature]
        .some((secret) => secret && input.reference.includes(secret))
      ? input.reference : undefined;
    const response = await this.request<GatewayTransactionResponse>(
      `${baseUrl}/transactions`, '/transactions',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${privateKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      reference,
    );
    return this.mapTransaction(response);
  }

  private getConfig() {
    const rawUrl = this.config.get<string>('PAYMENT_GATEWAY_URL')?.trim();
    const publicKey = this.config.get<string>('PAYMENT_PUBLIC_KEY')?.trim();
    const privateKey = this.config.get<string>('PAYMENT_PRIVATE_KEY')?.trim();
    const url = rawUrl ? URL.parse(rawUrl) : null;
    if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        !publicKey || !privateKey) {
      throw new PaymentGatewayUnavailableError('Payment gateway is not configured');
    }
    return { baseUrl: url.href.replace(/\/+$/, ''), publicKey, privateKey };
  }

  private pathSegment(value: string): string {
    if (!value.trim() || value === '.' || value === '..') {
      throw new PaymentGatewayUnavailableError();
    }
    return encodeURIComponent(value);
  }

  private mapTransaction(response: GatewayTransactionResponse): PaymentGatewayStatusResult {
    const data = response?.data;
    if (!isNonEmptyString(data?.id) || !isNonEmptyString(data.reference) ||
        !isNonEmptyString(data.currency) || !Number.isSafeInteger(data.amount_in_cents) ||
        data.amount_in_cents <= 0 || !statuses.has(data.status)) {
      throw new PaymentGatewayUnavailableError();
    }
    return {
      gatewayTransactionId: data.id,
      reference: data.reference,
      currency: data.currency,
      amountInCents: data.amount_in_cents,
      status: data.status,
    };
  }

  private async request<T>(
    url: string,
    endpoint: Endpoint,
    init: RequestInit & { method: 'GET' | 'POST' },
    reference?: string,
    budget?: GatewayReadBudget,
  ): Promise<T> {
    const isWrite = init.method === 'POST';
    let attempt = 0;
    try {
      return await retryWithExponentialBackoff(async () => {
        if (budget && remainingBudgetMs(budget) <= 0) {
          throw new BudgetExpiredError();
        }
        attempt++;
        const attemptScope = this.createAttemptSignal(budget);
        let response: Response | undefined;
        try {
          try {
            // Do not follow redirects: they can replay a POST or forward its sensitive body.
            response = await this.fetchImpl(url, { ...init, signal: attemptScope.signal, redirect: 'manual' });
          } catch {
            if (budget && remainingBudgetMs(budget) <= 0) throw new BudgetExpiredError();
            throw new GatewayTransportFailure();
          }
          if (budget && remainingBudgetMs(budget) <= 0) {
            void response.body?.cancel().catch(() => {});
            throw new BudgetExpiredError();
          }
          if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            throw new GatewayHttpFailure(response.status);
          }
          try {
            const parsed = await this.readJsonWithAbort<T>(response, attemptScope.signal);
            if (budget && remainingBudgetMs(budget) <= 0) {
              throw new BudgetExpiredError();
            }
            return parsed;
          } catch (error) {
            if (error instanceof BudgetExpiredError) throw error;
            if (error instanceof SyntaxError ||
                (typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'SyntaxError')) {
              throw new PaymentGatewayUnavailableError();
            }
            if (budget && remainingBudgetMs(budget) <= 0) throw new BudgetExpiredError();
            throw new GatewayTransportFailure();
          }
        } finally {
          attemptScope.dispose();
        }
      }, {
        maxAttempts: isWrite ? 1 : 3,
        baseDelayMs: 250,
        maxDelayMs: 2000,
        clock: this.clock,
        budget,
        shouldRetry: (error) => {
          // Never repeat a non-idempotent transaction creation: neither bare 429/503 nor transport errors prove non-creation.
          if (isWrite) return false;
          if (error instanceof GatewayHttpFailure) {
            return error.status === 429 || (error.status >= 500 && error.status < 600);
          }
          return error instanceof GatewayTransportFailure;
        },
        onRetry: (_, __, error) => this.logFailure(endpoint, attempt, error, reference),
      });
    } catch (error) {
      this.logFailure(endpoint, attempt, error, reference);
      if (isWrite && error instanceof GatewayTransportFailure) throw new GatewayTimeoutError();
      if (isWrite && error instanceof GatewayHttpFailure && (error.status === 400 || error.status === 422)) {
        throw new PaymentFailedError();
      }
      throw new PaymentGatewayUnavailableError();
    }
  }

  private createAttemptSignal(budget?: GatewayReadBudget): { signal: AbortSignal; dispose: () => void } {
    if (!budget) {
      return { signal: AbortSignal.timeout(10_000), dispose: () => {} };
    }
    const timeoutMs = Math.min(10_000, remainingBudgetMs(budget));
    if (timeoutMs <= 0) {
      throw new BudgetExpiredError();
    }
    const controller = new AbortController();
    const schedule = budget.setTimeout ?? this.clock.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
    const cancel = budget.clearTimeout ?? this.clock.clearTimeout ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    const timerHandle = schedule(() => {
      controller.abort(new DOMException('timeout', 'TimeoutError'));
    }, timeoutMs);
    const parentSignal = budget.signal;
    const onParentAbort = () => {
      controller.abort(parentSignal?.reason ?? new DOMException('aborted', 'AbortError'));
    };
    if (parentSignal) {
      if (parentSignal.aborted) {
        cancel(timerHandle);
        throw new BudgetExpiredError();
      }
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
    return {
      signal: controller.signal,
      dispose: () => {
        cancel(timerHandle);
        if (parentSignal) {
          parentSignal.removeEventListener('abort', onParentAbort);
        }
      },
    };
  }

  private async readJsonWithAbort<T>(response: Response, signal: AbortSignal): Promise<T> {
    if (signal.aborted) {
      void response.body?.cancel().catch(() => {});
      throw signal.reason ?? new DOMException('timeout', 'TimeoutError');
    }
    let onAbort: (() => void) | undefined;
    const abortPromise = new Promise<never>((_, reject) => {
      onAbort = () => {
        void response.body?.cancel().catch(() => {});
        reject(signal.reason ?? new DOMException('timeout', 'TimeoutError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      return await Promise.race([response.json() as Promise<T>, abortPromise]);
    } finally {
      if (onAbort) {
        signal.removeEventListener('abort', onAbort);
      }
    }
  }

  private logFailure(endpoint: Endpoint, attempt: number, error: unknown, reference?: string): void {
    this.logger.warn({
      endpoint,
      attempt,
      ...(error instanceof GatewayHttpFailure ? { status: error.status } : {}),
      ...(reference ? { reference } : {}),
    });
  }
}
