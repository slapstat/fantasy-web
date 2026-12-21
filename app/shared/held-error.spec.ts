import type { QueryKey, UseQueryResult } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useHeldError } from './held-error';

// The two fields the hook reads, as TanStack reports a query through a failure and its retry.
function query(error: Error | null, isFetching: boolean): UseQueryResult<unknown> {
  return { error, isFetching } as UseQueryResult<unknown>;
}

function held(initial: { readonly result: UseQueryResult<unknown>; readonly key: QueryKey }) {
  return renderHook(({ result, key }) => useHeldError(result, key), { initialProps: initial });
}

describe('useHeldError', () => {
  const failed = new Error('500');

  it('reports nothing while the first answer is on its way, and nothing once it lands', () => {
    const { result, rerender } = held({ result: query(null, true), key: ['a'] });
    expect(result.current).toBeNull();

    rerender({ result: query(null, false), key: ['a'] });
    expect(result.current).toBeNull();
  });

  it('reports a failure as the query does', () => {
    const { result } = held({ result: query(failed, false), key: ['a'] });

    expect(result.current).toBe(failed);
  });

  it('keeps the failure while the same request is tried again, as a reload keeps it', () => {
    const { result, rerender } = held({ result: query(failed, false), key: ['a', 1] });

    // TanStack clears the error the moment a query with no data fetches again.
    rerender({ result: query(null, true), key: ['a', 1] });
    expect(result.current).toBe(failed);
  });

  it('lets it go once the retry answers', () => {
    const { result, rerender } = held({ result: query(failed, false), key: ['a'] });
    rerender({ result: query(null, true), key: ['a'] });

    rerender({ result: query(null, false), key: ['a'] });
    expect(result.current).toBeNull();

    // Gone for good: the next fetch of the same request starts with nothing to report.
    rerender({ result: query(null, true), key: ['a'] });
    expect(result.current).toBeNull();
  });

  it('lets it go once something else is asked for, as new params do', () => {
    const { result, rerender } = held({ result: query(failed, false), key: ['a', 1] });

    rerender({ result: query(null, true), key: ['a', 2] });
    expect(result.current).toBeNull();

    // Back to the failed params while the other read is still out: a new read, not the old
    // failure, as a resource with its params changed back has no error left.
    rerender({ result: query(null, true), key: ['a', 1] });
    expect(result.current).toBeNull();
  });

  it("reports the retry's own failure in place of the first", () => {
    const again = new Error('502');
    const { result, rerender } = held({ result: query(failed, false), key: ['a'] });
    rerender({ result: query(null, true), key: ['a'] });

    rerender({ result: query(again, false), key: ['a'] });
    expect(result.current).toBe(again);
    rerender({ result: query(null, true), key: ['a'] });
    expect(result.current).toBe(again);
  });
});
