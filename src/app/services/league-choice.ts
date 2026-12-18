/**
 * The league the user last chose, in this device's storage, free of any framework: Angular's
 * `LeagueChoiceService` and React's league choice read and write it through these. The service's
 * comment says why it is remembered, and where.
 */

/** Which platform a chosen league belongs to, in the BFF's own spelling. */
export type LeaguePlatform = 'YAHOO' | 'ESPN';

export interface ChosenLeague {
  platform: LeaguePlatform;
  /** Yahoo's league key, or the ESPN league id. */
  leagueId: string;
  name: string;
}

const STORAGE_KEY = 'slapstat.league';
/** Where the Streamer Planner kept its league before every picker shared one. */
const PLANNER_STORAGE_KEY = 'slapstat.streamerPlanner.league';

/** Writes the choice down for the next screen and the next visit. */
export function storeLeagueChoice(league: ChosenLeague): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(league));
    localStorage.removeItem(PLANNER_STORAGE_KEY);
  } catch {
    // A private window, or storage the browser refuses: the choice still holds for this visit.
  }
}

export function forgetStoredLeagueChoice(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(PLANNER_STORAGE_KEY);
  } catch {
    // Nothing to clean up if it was never written.
  }
}

/** Last time's league, or the planner's from before there was one for every page. */
export function readLeagueChoice(): ChosenLeague | null {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(PLANNER_STORAGE_KEY) ?? 'null',
    );
    if (!stored || typeof stored !== 'object') {
      return null;
    }
    const league = stored as Partial<ChosenLeague>;
    const platform = league.platform === 'ESPN' ? 'ESPN' : 'YAHOO';
    return league.leagueId
      ? { platform, leagueId: league.leagueId, name: league.name ?? league.leagueId }
      : null;
  } catch {
    return null;
  }
}
