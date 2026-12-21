import type { LeagueProjectionSettingsResponse } from '../../../api/models/league-projection-settings-response';

/**
 * What the ESPN league card says and hands over, framework-free, so Angular's
 * `<app-espn-league-sync>` and React's `EspnLeagueSync` say it in the same words. The component's
 * own comment says why each is what it is.
 */

/**
 * What the league is read for: its settings, imported into a board; its teams, ranked by Team
 * Power Rankings; or its free agents, planned by the Streamer Planner. The form, the cookies and
 * the errors are the same every way; only what the card is called and what its button says differ.
 */
export type EspnLeaguePurpose = 'settings' | 'rankings' | 'planner';

export const ESPN_CARD_TITLES: Record<EspnLeaguePurpose, string> = {
  settings: 'Sync from your ESPN league',
  rankings: 'Rank your ESPN league',
  planner: 'Plan from your ESPN league',
};

/** What the button says on a page that reads the league rather than importing its settings. */
export const ESPN_READ_BUTTONS: Record<Exclude<EspnLeaguePurpose, 'settings'>, string> = {
  rankings: 'Show rankings',
  planner: 'Show free agents',
};

export interface EspnSyncResult {
  settings: LeagueProjectionSettingsResponse;
  leagueId: string;
  /** ESPN's own name for the league. Absent only if ESPN returned a league without one. */
  leagueName?: string;
}

/** The name a league ESPN accepted is remembered under, for the next page that picks one. */
export function chosenEspnLeagueName(leagueName: string | undefined, leagueId: string): string {
  return leagueName ?? `ESPN league ${leagueId}`;
}

/**
 * What a failed read of the league says, by the status the BFF answered (0 for anything that was
 * not an answer). A 400 means ESPN wants cookies it did not get, or did not like the ones it did.
 */
export function espnSyncErrorMessage(status: number, hadCredentials: boolean): string {
  if (status === 400) {
    return hadCredentials
      ? 'ESPN did not accept those cookies. Check the league ID and make sure espn_s2 and SWID were copied in full.'
      : 'This league is private. Add your espn_s2 and SWID cookies, then sync again.';
  }
  if (status === 404) {
    return 'No ESPN league found for that id.';
  }
  return "Couldn't load the league settings from ESPN. Please try again.";
}
