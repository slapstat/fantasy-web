import type { LeagueProjectionSettingsResponse } from '../../../api/models/league-projection-settings-response';

/**
 * What a Yahoo league sync hands its host: the league's settings, mapped for a projection, and
 * which league they came from. Framework-free, so Angular's `<app-yahoo-league-sync>` and React's
 * `YahooLeagueSync` hand over the same thing.
 */
export interface YahooSyncResult {
  settings: LeagueProjectionSettingsResponse;
  leagueName: string;
  leagueKey: string;
}
