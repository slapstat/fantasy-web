import type { PlayerSplitResponse } from '../../../src/app/api/models/player-split-response';
import type { SplitSeasonListResponse } from '../../../src/app/api/models/split-season-list-response';
import {
  type GameSpan,
  type HotPlayer,
  MAX_PLAYERS,
  type RosterLeague,
  toGoalie,
  toSkater,
} from '../../../src/app/services/whos-hot-splits';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';

/**
 * The calls Angular's `WhosHotService` makes, over the typed client, shaped by the same
 * framework-free mapping (`whos-hot-splits.ts`). Each takes the query's abort signal: Angular's
 * service stays with observables so that a span the reader has moved on from is aborted at the
 * server rather than run to completion, and TanStack aborts a query nobody reads any more once
 * its `queryFn` has taken the signal.
 */

/** TanStack Query's keys for what the page reads. */
export const whosHotKeys = {
  seasons: ['whos-hot', 'seasons'] as const,
  players: ['whos-hot', 'players'] as const,
  /** No span yet is a key of its own, which nothing is fetched under. */
  splits: (span: GameSpan | undefined) => ['whos-hot', 'splits', span ?? null] as const,
  /**
   * No league to ask is a key of its own, which nothing is fetched under. `syncedAt` is the sync
   * the league came from, so a re-sync reads the rosters again.
   */
  rostered: (league: RosterLeague | null, syncedAt: string | null) =>
    ['whos-hot', 'rostered', league, syncedAt] as const,
};

/**
 * Every season the leaderboard can measure, with its own length and how far it has got, and the
 * season to open on.
 */
export async function splitSeasons(signal?: AbortSignal): Promise<SplitSeasonListResponse> {
  return unwrap(api.GET('/api/v1/projection-model/splits/seasons', { signal }));
}

/** Every player a team in the league holds today, by the pool's id. */
export async function rosteredPlayerIds(
  league: RosterLeague,
  signal?: AbortSignal,
): Promise<ReadonlySet<number>> {
  const rostered = await unwrap(
    api.GET('/api/v1/leagues/rostered-players', {
      params: { query: { platform: league.platform, leagueId: league.leagueId } },
      signal,
    }),
  );
  return new Set(rostered.playerIds);
}

/** The skaters' and goalies' measured lines over the span, skaters first, as board rows. */
export async function splits(span: GameSpan, signal?: AbortSignal): Promise<HotPlayer[]> {
  // In the order Angular's client writes them, the ones a span leaves out dropped.
  const query = {
    season: span.season,
    fromGame: span.fromGame,
    toGame: span.toGame,
    lastGames: span.lastGames,
    limit: MAX_PLAYERS,
  };
  // Angular's `forkJoin` lets go of the other request when one fails, which aborts it.
  const both = new AbortController();
  if (signal?.aborted) {
    both.abort(signal.reason);
  }
  signal?.addEventListener('abort', () => both.abort(signal.reason), { once: true });
  const [skaters, goalies] = await Promise.all([
    unwrap(
      api.GET('/api/v1/projection-model/splits/skaters', {
        params: { query },
        signal: both.signal,
      }),
    ),
    unwrap(
      api.GET('/api/v1/projection-model/splits/goalies', {
        params: { query },
        signal: both.signal,
      }),
    ),
  ]).catch((failure: unknown) => {
    both.abort();
    throw failure;
  });
  return [
    ...(skaters as unknown as PlayerSplitResponse[]).map(toSkater),
    ...(goalies as unknown as PlayerSplitResponse[]).map(toGoalie),
  ];
}
