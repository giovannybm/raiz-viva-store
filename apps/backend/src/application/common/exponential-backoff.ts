export interface BackoffClock {
  sleep(ms: number): Promise<void>;
  /** Returns a number in [0, 1). */
  random(): number;
}

export const defaultBackoffClock: BackoffClock = {
  sleep: (ms: number) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    }),
  random: () => Math.random(),
};

export interface RetryBackoffOptions {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly shouldRetry: (error: unknown, attempt: number) => boolean;
  readonly clock?: BackoffClock;
  readonly onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

export interface PollBackoffOptions<T> {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly isTerminal: (value: T) => boolean;
  readonly clock?: BackoffClock;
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

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      if (attempt >= maxAttempts || !options.shouldRetry(error, attempt)) {
        throw error;
      }

      const delayMs = computeFullJitterDelayMs(
        attempt - 1,
        options.baseDelayMs,
        options.maxDelayMs,
        clock.random,
      );

      options.onRetry?.(attempt, delayMs, error);
      await clock.sleep(delayMs);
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

  let lastValue!: T;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    lastValue = await operation();

    if (options.isTerminal(lastValue)) {
      options.onPoll?.(attempt, lastValue, null);
      return {
        value: lastValue,
        attempts: attempt,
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
      options.onPoll?.(attempt, lastValue, delayMs);
      await clock.sleep(delayMs);
    } else {
      options.onPoll?.(attempt, lastValue, null);
    }
  }

  return {
    value: lastValue,
    attempts: maxAttempts,
    timedOut: true,
  };
}
