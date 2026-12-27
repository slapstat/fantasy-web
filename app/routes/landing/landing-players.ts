import { useQuery } from '@tanstack/react-query';
import type { Player } from '../../../src/app/models/player.model';
import { getPlayers } from '../../projections/projection-api';
import { useHeldError } from '../../shared/held-error';

const PLAYERS_KEY = ['landing', 'players'] as const;

const NO_PLAYERS: Player[] = [];

/** What the landing page's two rankings read of the pool. */
export interface LandingPlayers {
  /** The pool; empty until it has arrived, and while it could not be read. */
  readonly players: Player[];
  readonly isLoading: boolean;
  /** Why it could not be read, kept while it is read again, as Angular's resource keeps it. */
  readonly error: unknown;
  readonly reload: () => void;
}

/**
 * The player pool the landing page ranks, read once and shared by the lineup card in the hero and
 * the editor below it: Angular's `LandingPlayersService`, one query for both. Held for as long as
 * the document lives, a failed read included, as Angular's root service held it: coming back to
 * the page draws what was read before.
 *
 * Not read while the page is rendered at build time, which would bake in a table that goes stale
 * with the next sync, nor before the visitor is let through (`landing.tsx`). Until then the pool
 * is empty and not loading, and both consumers draw their waiting state.
 */
export function useLandingPlayers(): LandingPlayers {
  const query = useQuery({
    queryKey: PLAYERS_KEY,
    queryFn: () => getPlayers(),
    staleTime: Infinity,
    gcTime: Infinity,
    retryOnMount: false,
  });
  const error = useHeldError(query, PLAYERS_KEY);
  const { refetch } = query;
  return {
    players: query.data ?? NO_PLAYERS,
    isLoading: query.isFetching,
    error,
    reload: () => {
      void refetch();
    },
  };
}
