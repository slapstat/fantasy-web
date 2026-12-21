import { hashKey, type QueryKey, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

/**
 * A query's error as Angular's resource reports one: kept while a retry of the same request is
 * under way, as `reload()` keeps the failed answer until the new one lands, where TanStack clears
 * it the moment a query with no data starts fetching again. Gone with an answer, or once something
 * else is asked for, as a resource's is when its params change.
 */
export function useHeldError(query: UseQueryResult<unknown>, queryKey: QueryKey): unknown {
  const hash = hashKey(queryKey);
  const [held, setHeld] = useState<{ readonly hash: string; readonly error: unknown } | null>(null);
  if (query.error) {
    if (held?.hash !== hash || held.error !== query.error) {
      setHeld({ hash, error: query.error });
    }
    return query.error;
  }
  // Let go once the asking is over, or as soon as something else is asked for: a return to the
  // failed params while the other read is out is a new read, as a resource's new params are.
  if (held && (!query.isFetching || held.hash !== hash)) {
    setHeld(null);
  }
  return query.isFetching && held?.hash === hash ? held.error : null;
}
