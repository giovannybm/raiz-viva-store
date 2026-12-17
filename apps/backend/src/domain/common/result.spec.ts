import { andThen, err, map, match, ok, type Result } from './result';

describe('ROP Result<T, E>', () => {
  it('constructs Ok values', () => {
    const res = ok(42);
    expect(res).toEqual({ ok: true, value: 42 });
  });

  it('constructs Err values', () => {
    const res = err('fail');
    expect(res).toEqual({ ok: false, error: 'fail' });
  });

  describe('map', () => {
    it('transforms Ok values', () => {
      const res = map(ok(21), (n) => n * 2);
      expect(res).toEqual({ ok: true, value: 42 });
    });

    it('short-circuits Err without invoking mapper', () => {
      const mapper = jest.fn((n: number) => n * 2);
      const input: Result<number, string> = err('boom');
      const res = map(input, mapper);

      expect(res).toEqual({ ok: false, error: 'boom' });
      expect(mapper).not.toHaveBeenCalled();
    });
  });

  describe('andThen', () => {
    it('chains Ok into a subsequent Ok Result', () => {
      const res = andThen(ok(10), (n) => ok(n + 5));
      expect(res).toEqual({ ok: true, value: 15 });
    });

    it('chains Ok into an Err Result', () => {
      const res = andThen(ok(0), (n) => (n > 0 ? ok(n) : err('non-positive')));
      expect(res).toEqual({ ok: false, error: 'non-positive' });
    });

    it('short-circuits Err without invoking continuation', () => {
      const next = jest.fn((n: number) => ok(n + 1));
      const input: Result<number, string> = err('initial-error');
      const res = andThen(input, next);

      expect(res).toEqual({ ok: false, error: 'initial-error' });
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('match', () => {
    it('dispatches to ok handler on Ok', () => {
      const output = match(ok('ready'), {
        ok: (value) => `OK:${value}`,
        err: (error) => `ERR:${error}`,
      });
      expect(output).toBe('OK:ready');
    });

    it('dispatches to err handler on Err', () => {
      const input: Result<string, string> = err('unavailable');
      const output = match(input, {
        ok: (value) => `OK:${value}`,
        err: (error) => `ERR:${error}`,
      });
      expect(output).toBe('ERR:unavailable');
    });
  });
});
