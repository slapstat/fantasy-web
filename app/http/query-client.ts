import { QueryClient } from '@tanstack/react-query';

/**
 * Loads as Angular's resources do: once when a page opens and again when it asks, never on its
 * own.
 *
 * - No retries: the fetch layers (`api-fetch.ts`) already retry a blip and give each call its
 *   deadline, so a failed query shows its error state at once instead of being retried on top.
 * - Not refetched when the window regains focus or the browser comes back online, which Angular's
 *   pages never do either.
 * - `networkMode: 'always'`: offline, a request fails and the page shows its error state (status
 *   0, as in Angular), rather than waiting paused in its loading state until the browser says it
 *   is online again.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        networkMode: 'always',
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}

export const queryClient = createQueryClient();
