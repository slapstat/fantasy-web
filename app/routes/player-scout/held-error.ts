import { hashKey, type QueryKey, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

/**
 * A query's error as Angular's resource reports one: kept while a retry of the same request is
 * under way, as `reload()` keeps the failed answer until the new one lands, where TanStack clears
 * it the moment a query with no data starts fetching again. Gone with an answer, or once something
 * else is asked for, as a resource's is when its params change.
 *
 * Who's Hot's `useHeldError` (app/routes/whos-hot/whos-hot.tsx), local to this page as that one
 * is to its own, with one change: an error is let go as soon as something else is asked, not only
 * once the asking is over. Who's Hot's keeps it through a read of other params, so a return to the
 * failed params before that read answers showed the old failure over the new read, where a
 * resource whose params change has no error left.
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
  if (held && (!query.isFetching || held.hash !== hash)) {
    setHeld(null);
  }
  return query.isFetching && held?.hash === hash ? held.error : null;
}
