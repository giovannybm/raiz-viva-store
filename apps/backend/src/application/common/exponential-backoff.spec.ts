import {
  BudgetExpiredError,
  computeFullJitterDelayMs,
  createDeadlineBudget,
  pollWithExponentialBackoff,
  retryWithExponentialBackoff,
  type BackoffClock,
} from './exponential-backoff';

function createFakeClock(randomValue = 0.5): {
  clock: BackoffClock;
  sleepMock: jest.Mock<Promise<void>, [number]>;
} {
  const sleepMock = jest.fn<Promise<void>, [number]>(async () => undefined);
  return {
    clock: {
      sleep: sleepMock,
      random: () => randomValue,
    },
    sleepMock,
  };
}

describe('exponential-backoff', () => {
  describe('computeFullJitterDelayMs', () => {
    it('computes floor(random * min(maxDelayMs, baseDelayMs * 2^attempt)) and respects maxDelayMs cap', () => {
      const randomHalf = () => 0.5;
      expect(computeFullJitterDelayMs(0, 500, 8000, randomHalf)).toBe(250);
      expect(computeFullJitterDelayMs(1, 500, 8000, randomHalf)).toBe(500);
      expect(computeFullJitterDelayMs(2, 500, 8000, randomHalf)).toBe(1000);
      expect(computeFullJitterDelayMs(3, 500, 8000, randomHalf)).toBe(2000);
      expect(computeFullJitterDelayMs(4, 500, 8000, randomHalf)).toBe(4000);
      // 500 * 2^5 = 16000 -> capped at 8000 -> 0.5 * 8000 = 4000
      expect(computeFullJitterDelayMs(5, 500, 8000, randomHalf)).toBe(4000);
      expect(computeFullJitterDelayMs(10, 500, 8000, () => 0.9999)).toBe(7999);
      expect(computeFullJitterDelayMs(0, 500, 8000, () => 0)).toBe(0);
    });
  });

  describe('retryWithExponentialBackoff', () => {
    it('retries transient failures up to maxAttempts with jittered delays and resolves on success', async () => {
      const { clock, sleepMock } = createFakeClock(0.5);
      const onRetry = jest.fn();
      const operation = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(new Error('transient-1'))
        .mockRejectedValueOnce(new Error('transient-2'))
        .mockResolvedValueOnce('ok-value');

      const result = await retryWithExponentialBackoff(operation, {
        maxAttempts: 4,
        baseDelayMs: 500,
        maxDelayMs: 8000,
        shouldRetry: () => true,
        clock,
        onRetry,
      });

      expect(result).toBe('ok-value');
      expect(operation).toHaveBeenCalledTimes(3);
      expect(sleepMock).toHaveBeenCalledTimes(2);
      expect(sleepMock).toHaveBeenNthCalledWith(1, 250);
      expect(sleepMock).toHaveBeenNthCalledWith(2, 500);
      expect(onRetry).toHaveBeenCalledTimes(2);
      expect(onRetry).toHaveBeenNthCalledWith(1, 1, 250, expect.any(Error));
      expect(onRetry).toHaveBeenNthCalledWith(2, 2, 500, expect.any(Error));
    });

    it('fails immediately without sleeping when shouldRetry returns false', async () => {
      const { clock, sleepMock } = createFakeClock(0.5);
      const nonRetryableError = new Error('client-400-validation');
      const operation = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(nonRetryableError);

      await expect(
        retryWithExponentialBackoff(operation, {
          maxAttempts: 4,
          baseDelayMs: 500,
          maxDelayMs: 8000,
          shouldRetry: () => false,
          clock,
        }),
      ).rejects.toBe(nonRetryableError);

      expect(operation).toHaveBeenCalledTimes(1);
      expect(sleepMock).not.toHaveBeenCalled();
    });

    it('rethrows the final error after exhausting maxAttempts with maxAttempts - 1 sleeps', async () => {
      const { clock, sleepMock } = createFakeClock(0.5);
      const finalError = new Error('transient-final');
      const operation = jest
        .fn<Promise<string>, []>()
        .mockRejectedValueOnce(new Error('transient-1'))
        .mockRejectedValueOnce(new Error('transient-2'))
        .mockRejectedValueOnce(finalError);

      await expect(
        retryWithExponentialBackoff(operation, {
          maxAttempts: 3,
          baseDelayMs: 500,
          maxDelayMs: 8000,
          shouldRetry: () => true,
          clock,
        }),
      ).rejects.toBe(finalError);

      expect(operation).toHaveBeenCalledTimes(3);
      expect(sleepMock).toHaveBeenCalledTimes(2);
      expect(sleepMock).toHaveBeenNthCalledWith(1, 250);
      expect(sleepMock).toHaveBeenNthCalledWith(2, 500);
    });
  });

  describe('pollWithExponentialBackoff', () => {
    it('stops as soon as isTerminal returns true and returns timedOut: false', async () => {
      const { clock, sleepMock } = createFakeClock(0.5);
      const onPoll = jest.fn();
      const operation = jest
        .fn<Promise<{ status: string }>, []>()
        .mockResolvedValueOnce({ status: 'PENDING' })
        .mockResolvedValueOnce({ status: 'PENDING' })
        .mockResolvedValueOnce({ status: 'APPROVED' });

      const result = await pollWithExponentialBackoff(operation, {
        maxAttempts: 6,
        baseDelayMs: 500,
        maxDelayMs: 8000,
        isTerminal: (value) => value.status !== 'PENDING',
        clock,
        onPoll,
      });

      expect(result).toEqual({
        value: { status: 'APPROVED' },
        attempts: 3,
        timedOut: false,
      });
      expect(operation).toHaveBeenCalledTimes(3);
      expect(sleepMock).toHaveBeenCalledTimes(2);
      expect(sleepMock).toHaveBeenNthCalledWith(1, 250);
      expect(sleepMock).toHaveBeenNthCalledWith(2, 500);
      expect(onPoll).toHaveBeenCalledTimes(3);
    });

    it('caps at maxAttempts when isTerminal stays false and returns timedOut: true after maxAttempts - 1 sleeps', async () => {
      const { clock, sleepMock } = createFakeClock(0.5);
      const operation = jest
        .fn<Promise<{ status: string; seq: number }>, []>()
        .mockImplementationOnce(async () => ({ status: 'PENDING', seq: 1 }))
        .mockImplementationOnce(async () => ({ status: 'PENDING', seq: 2 }))
        .mockImplementationOnce(async () => ({ status: 'PENDING', seq: 3 }))
        .mockImplementationOnce(async () => ({ status: 'PENDING', seq: 4 }))
        .mockImplementationOnce(async () => ({ status: 'PENDING', seq: 5 }))
        .mockImplementationOnce(async () => ({ status: 'PENDING', seq: 6 }));

      const result = await pollWithExponentialBackoff(operation, {
        maxAttempts: 6,
        baseDelayMs: 500,
        maxDelayMs: 8000,
        isTerminal: (value) => value.status !== 'PENDING',
        clock,
      });

      expect(result).toEqual({
        value: { status: 'PENDING', seq: 6 },
        attempts: 6,
        timedOut: true,
      });
      expect(operation).toHaveBeenCalledTimes(6);
      expect(sleepMock).toHaveBeenCalledTimes(5);
      expect(sleepMock.mock.calls.map(([ms]) => ms)).toEqual([
        250, 500, 1000, 2000, 4000,
      ]);
    });

    it('rejects late terminal evidence after deadline and skips sleeps that exceed remaining budget', async () => {
      let nowMs = 100;
      const clock: BackoffClock = {
        now: () => nowMs,
        random: () => 0.5,
        sleep: jest.fn(async (ms: number) => {
          nowMs += ms;
        }),
      };
      const budget = createDeadlineBudget(500, clock);
      const operation = jest
        .fn<Promise<{ status: string }>, []>()
        .mockImplementationOnce(async () => {
          nowMs += 400; // 100 ms remaining; jittered delay for attempt 0 (base 500, r=0.5) is 250 ms >= 100 ms -> skip sleep
          return { status: 'PENDING' };
        });

      const skipped = await pollWithExponentialBackoff(operation, {
        maxAttempts: 6,
        baseDelayMs: 500,
        maxDelayMs: 8000,
        isTerminal: (v) => v.status !== 'PENDING',
        clock,
        budget,
      });
      expect(skipped).toEqual({ value: { status: 'PENDING' }, attempts: 1, timedOut: true });
      expect(clock.sleep).not.toHaveBeenCalled();

      // Late terminal evidence arriving after deadline is rejected (timedOut: true).
      nowMs = 100;
      const lateBudget = createDeadlineBudget(300, clock);
      const lateOp = jest.fn(async () => {
        nowMs += 350;
        return { status: 'APPROVED' };
      });
      const lateResult = await pollWithExponentialBackoff(lateOp, {
        maxAttempts: 6,
        baseDelayMs: 500,
        maxDelayMs: 8000,
        isTerminal: (v) => v.status !== 'PENDING',
        clock,
        budget: lateBudget,
      });
      expect(lateResult).toEqual({ value: { status: 'APPROVED' }, attempts: 1, timedOut: true });
    });

    it('stops retrying immediately with BudgetExpiredError when remaining budget cannot cover backoff sleep', async () => {
      let nowMs = 0;
      const clock: BackoffClock = {
        now: () => nowMs,
        random: () => 0.5,
        sleep: jest.fn(async (ms: number) => {
          nowMs += ms;
        }),
      };
      const budget = createDeadlineBudget(200, clock);
      const operation = jest.fn(async () => {
        nowMs += 100; // 100 ms left, retry delay is 125 ms >= 100 ms
        throw new Error('transient');
      });

      await expect(
        retryWithExponentialBackoff(operation, {
          maxAttempts: 3,
          baseDelayMs: 250,
          maxDelayMs: 2000,
          shouldRetry: () => true,
          clock,
          budget,
        }),
      ).rejects.toBeInstanceOf(BudgetExpiredError);
      expect(operation).toHaveBeenCalledTimes(1);
      expect(clock.sleep).not.toHaveBeenCalled();
    });
  });
});
