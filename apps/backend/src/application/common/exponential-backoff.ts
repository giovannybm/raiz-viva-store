export interface BackoffClock {
  sleep(ms: number): Promise<void>;
  /** Returns a number in [0, 1). */
  random(): number;
  /** Returns a monotonic timestamp in milliseconds. Defaults to performance.now(). */
  now?(): number;
  setTimeout?(callback: () => void, ms: number): unknown;
  clearTimeout?(handle: unknown): void;
}

export interface DeadlineBudget {
  readonly deadlineMs: number;
  readonly now: () => number;
  readonly signal?: AbortSignal;
  readonly setTimeout?: (callback: () => void, ms: number) => unknown;
  readonly clearTimeout?: (handle: unknown) => void;
}

export class BudgetExpiredError extends Error {
  constructor() {
    super('Operation deadline budget expired');
    this.name = 'BudgetExpiredError';
  }
}

export const defaultBackoffClock: BackoffClock = {
  sleep: (ms: number) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    }),
  random: () => Math.random(),
  now: () => performance.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function remainingBudgetMs(budget?: DeadlineBudget): number {
  if (!budget) return Number.POSITIVE_INFINITY;
  if (budget.signal?.aborted) return 0;
  return Math.max(0, budget.deadlineMs - budget.now());
}

export function createDeadlineBudget(
  totalBudgetMs: number,
  clock: BackoffClock = defaultBackoffClock,
): DeadlineBudget {
  const now = clock.now ? () => clock.now!() : () => performance.now();
  return {
    deadlineMs: now() + Math.max(0, totalBudgetMs),
    now,
    ...(clock.setTimeout ? { setTimeout: clock.setTimeout.bind(clock) } : {}),
    ...(clock.clearTimeout ? { clearTimeout: clock.clearTimeout.bind(clock) } : {}),
  };
}

export interface RetryBackoffOptions {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly shouldRetry: (error: unknown, attempt: number) => boolean;
  readonly clock?: BackoffClock;
  readonly budget?: DeadlineBudget;
  readonly onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

export interface PollBackoffOptions<T> {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly isTerminal: (value: T) => boolean;
  readonly clock?: BackoffClock;
  readonly budget?: DeadlineBudget;
  readonly onPoll?: (attempt: number, value: T, nextDelayMs: number | null) => void;
}

export interface PollBackoffResult<T> {
  readonly value: T;
  readonly attempts: number;
  readonly timedOut: boolean;
}

/**
 * AWS Full Jitter backoff delay:
 * floor(random() * min(maxDelayMs, baseDelayMs * 2^attempt))
 */
export function computeFullJitterDelayMs(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  random: () => number = Math.random,
): number {
  const safeAttempt = Math.max(0, attempt);
  const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** safeAttempt);
  return Math.max(0, Math.floor(random() * cap));
}

export async function retryWithExponentialBackoff<T>(
  operation: () => Promise<T>,
  options: RetryBackoffOptions,
): Promise<T> {
  const clock = options.clock ?? defaultBackoffClock;
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts));
  const { budget } = options;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (budget && remainingBudgetMs(budget) <= 0) {
      throw lastError ?? new BudgetExpiredError();
    }

    try {
      const value = await operation();
      if (budget && remainingBudgetMs(budget) <= 0) {
        throw new BudgetExpiredError();
      }
      return value;
    } catch (error) {
      lastError = error;

      if (
        error instanceof BudgetExpiredError ||
        attempt >= maxAttempts ||
        !options.shouldRetry(error, attempt)
      ) {
        throw error;
      }

      const delayMs = computeFullJitterDelayMs(
        attempt - 1,
        options.baseDelayMs,
        options.maxDelayMs,
        clock.random,
      );

      if (budget) {
        const remaining = remainingBudgetMs(budget);
        if (remaining <= 0 || delayMs >= remaining) {
          throw new BudgetExpiredError();
        }
      }

      options.onRetry?.(attempt, delayMs, error);
      await clock.sleep(delayMs);

      if (budget && remainingBudgetMs(budget) <= 0) {
        throw new BudgetExpiredError();
      }
    }
  }

  throw lastError;
}

export async function pollWithExponentialBackoff<T>(
  operation: () => Promise<T>,
  options: PollBackoffOptions<T>,
): Promise<PollBackoffResult<T>> {
  const clock = options.clock ?? defaultBackoffClock;
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts));
  const { budget } = options;

  let lastValue!: T;
  let attempts = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (budget && remainingBudgetMs(budget) <= 0) {
      return { value: lastValue, attempts, timedOut: true };
    }

    attempts = attempt;
    lastValue = await operation();

    // Reject late evidence that arrived after the shared deadline expired.
    if (budget && remainingBudgetMs(budget) <= 0) {
      options.onPoll?.(attempt, lastValue, null);
      return { value: lastValue, attempts, timedOut: true };
    }

    if (options.isTerminal(lastValue)) {
      options.onPoll?.(attempt, lastValue, null);
      return {
        value: lastValue,
        attempts,
        timedOut: false,
      };
    }

    if (attempt < maxAttempts) {
      const delayMs = computeFullJitterDelayMs(
        attempt - 1,
        options.baseDelayMs,
        options.maxDelayMs,
        clock.random,
      );
      if (budget) {
        const remaining = remainingBudgetMs(budget);
        if (remaining <= 0 || delayMs >= remaining) {
          options.onPoll?.(attempt, lastValue, null);
          return { value: lastValue, attempts, timedOut: true };
        }
      }
      options.onPoll?.(attempt, lastValue, delayMs);
      await clock.sleep(delayMs);
      if (budget && remainingBudgetMs(budget) <= 0) {
        return { value: lastValue, attempts, timedOut: true };
      }
    } else {
      options.onPoll?.(attempt, lastValue, null);
    }
  }

  return {
    value: lastValue,
    attempts,
    timedOut: true,
  };
}
