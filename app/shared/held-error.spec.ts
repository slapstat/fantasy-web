import type { QueryKey, UseQueryResult } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useHeldError } from './held-error';

// What Angular's resource reports as its error while its params and reloads move: the failure kept
// through a reload of the same params, and gone with an answer or with other params.

interface Step {
  readonly key: QueryKey;
  readonly error: Error | null;
  readonly isFetching: boolean;
}

function held(first: Step) {
  const { result, rerender } = renderHook(
    ({ key, error, isFetching }: Step) =>
      useHeldError({ error, isFetching } as UseQueryResult<unknown>, key),
    { initialProps: first },
  );
  return {
    now: () => result.current,
    then: (step: Step) => rerender(step),
  };
}

describe('useHeldError', () => {
  const failed = new Error('502');
  const K1 = ['players', 'K1'];
  const K2 = ['players', 'K2'];

  it('keeps the failure through a retry of the same request, and lets it go with the answer', () => {
    const error = held({ key: K1, error: failed, isFetching: false });
    expect(error.now()).toBe(failed);

    // TanStack clears its error as the retry starts; Angular's `reload()` does not.
    error.then({ key: K1, error: null, isFetching: true });
    expect(error.now()).toBe(failed);

    error.then({ key: K1, error: null, isFetching: false });
    expect(error.now()).toBeNull();
  });

  it('has no failure while other params are read, nor on a return before they answer', () => {
    const error = held({ key: K1, error: failed, isFetching: false });

    error.then({ key: K2, error: null, isFetching: true });
    expect(error.now()).toBeNull();

    // Back to the failed params while the other read is still out: a new read, not the old failure.
    error.then({ key: K1, error: null, isFetching: true });
    expect(error.now()).toBeNull();
  });

  it("reports a new failure of the same params as that request's own", () => {
    const error = held({ key: K1, error: failed, isFetching: false });
    const again = new Error('504');

    error.then({ key: K1, error: null, isFetching: true });
    error.then({ key: K1, error: again, isFetching: false });
    expect(error.now()).toBe(again);
  });
});
