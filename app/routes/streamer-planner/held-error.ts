import { hashKey, type QueryKey, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

/**
 * A query's error as Angular's resource reports one: kept while a retry of the same request is
 * under way, as `reload()` keeps the failed answer until the new one lands, where TanStack clears
 * it the moment a query with no data starts fetching again. Gone with an answer, or once something
 * else is asked for, as a resource's is when its params change.
 *
 * Who's Hot's `useHeldError` (app/routes/whos-hot/whos-hot.tsx), as it is: that one is local to
 * its page, and lifting it to app/shared would change a page outside this one's port.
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
  if (!query.isFetching) {
    if (held) {
      setHeld(null);
    }
    return null;
  }
  return held?.hash === hash ? held.error : null;
}
