import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { LeaguePlatform } from '../../../src/app/services/league-choice';
import {
  type ScoutList,
  type ScoutQuery,
  type ScoutTeamAnswer,
  toScoutList,
  toScoutTeamAnswer,
} from '../../../src/app/services/player-scout';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';
import { espnLeagueSettings, yahooLeagueSettings } from '../../leagues/league-api';

/**
 * The calls Angular's Player Scout page makes (`PlayerScoutService`, and `YahooService` or
 * `EspnService` for the league's settings), over the typed client, shaped by the same
 * framework-free mapping (`src/app/services/player-scout.ts`). None takes an abort signal:
 * Angular's are promises (`Api.invoke`) wrapped in `from`, so a request the page has moved on
 * from runs to its end there too, and its answer is dropped.
 */

/** TanStack Query's keys for what the page reads, each per league as Angular's resources are. */
export const playerScoutKeys = {
  /** No league yet is a key of its own, which nothing is fetched under. */
  players: (platform: LeaguePlatform | null, leagueId: string | null, since: string | null) =>
    ['player-scout', 'players', platform, leagueId, since] as const,
  settings: (platform: LeaguePlatform | null, leagueId: string | null) =>
    ['player-scout', 'settings', platform, leagueId] as const,
  team: (platform: LeaguePlatform | null, leagueId: string | null) =>
    ['player-scout', 'team', platform, leagueId] as const,
};

/**
 * Every player in the league the model projects, with its view of him now and on the query's
 * day: Angular's `PlayerScoutService.players`, which leaves `since` out when there is none.
 */
export async function scoutPlayers(
  platform: LeaguePlatform,
  leagueId: string,
  query: ScoutQuery,
): Promise<ScoutList> {
  const answer = await unwrap(
    api.GET('/api/v1/player-scout/players', {
      params: { query: { platform, leagueId, since: query.since ?? undefined } },
    }),
  );
  return toScoutList(answer);
}

/** The user's own team in the league, and every club's nights: `PlayerScoutService.myTeam`. */
export async function scoutMyTeam(
  platform: LeaguePlatform,
  leagueId: string,
): Promise<ScoutTeamAnswer> {
  const answer = await unwrap(
    api.GET('/api/v1/player-scout/my-team', {
      params: { query: { platform, leagueId } },
    }),
  );
  return toScoutTeamAnswer(answer);
}

/**
 * The league's scoring, size and roster: Angular's `settingsResource`, from Yahoo's or ESPN's
 * service by the league's platform.
 */
export function leagueSettings(
  platform: LeaguePlatform,
  leagueId: string,
): Promise<LeagueProjectionSettingsResponse> {
  return platform === 'YAHOO' ? yahooLeagueSettings(leagueId) : espnLeagueSettings(leagueId);
}
