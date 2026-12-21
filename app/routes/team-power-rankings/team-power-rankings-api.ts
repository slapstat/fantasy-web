import type { LeagueSummaryResponse } from '../../../src/app/api/models/league-summary-response';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { RestOfSeasonStatusResponse } from '../../../src/app/api/models/rest-of-season-status-response';
import { type RankBy, rankByParams } from '../../../src/app/team-power-rankings/rank-by';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';

/**
 * The calls Angular's Team Power Rankings page makes through its services (`LeagueSummaryService`,
 * `RestOfSeasonService`, `ProjectionStorageService.listAll`), over the typed client. As Angular's
 * `Api.invoke` they are promises nobody aborts, so a league the reader moved on from is read to
 * its end. The query goes out as `rankByParams` writes it: a board by its id, else the source.
 */

/** TanStack Query's keys for what the page reads. */
export const teamPowerRankingsKeys = {
  /** Everything the account holds, boards and drafts together. */
  listed: ['team-power-rankings', 'projections'] as const,
  /**
   * One league ranked by one choice. `read` counts the ESPN card's reads: Angular's page reads an
   * ESPN league again each time the card hands it over, even the same league.
   */
  rankings: (kind: 'yahoo' | 'espn' | 'draft', id: string, rankBy: RankBy, read = 0) =>
    ['team-power-rankings', kind, id, rankBy, read] as const,
  /**
   * Whether a season is under way for the model: Angular's `RestOfSeasonService`, provided in root,
   * so asked once for the whole app rather than once per visit.
   */
  restOfSeason: ['rest-of-season', 'status'] as const,
};

/**
 * Totals a Yahoo league's teams: Angular's `LeagueSummaryService.yahooLeague`, whose comment says
 * why the key and the choice are all that goes out.
 */
export async function yahooLeagueSummary(
  leagueKey: string,
  rankBy: RankBy,
): Promise<LeagueSummaryResponse> {
  return unwrap(
    api.GET('/api/v1/league-summaries/yahoo/{leagueKey}', {
      params: { path: { leagueKey }, query: rankByParams(rankBy) },
    }),
  );
}

/** Totals an ESPN league's teams: Angular's `LeagueSummaryService.espnLeague`. */
export async function espnLeagueSummary(
  leagueId: string,
  rankBy: RankBy,
): Promise<LeagueSummaryResponse> {
  return unwrap(
    api.GET('/api/v1/league-summaries/espn/{leagueId}', {
      params: { path: { leagueId }, query: rankByParams(rankBy) },
    }),
  );
}

/** Totals one of the user's own drafts: Angular's `LeagueSummaryService.draft`. */
export async function draftLeagueSummary(
  draftId: string,
  rankBy: RankBy,
): Promise<LeagueSummaryResponse> {
  return unwrap(
    api.GET('/api/v1/league-summaries/drafts/{draftId}', {
      params: { path: { draftId }, query: rankByParams(rankBy) },
    }),
  );
}

/** Boards and drafts together: Angular's `ProjectionStorageService.listAll`, unfiltered. */
export async function listAllProjections(): Promise<ProjectionSummaryResponse[]> {
  return unwrap(api.GET('/api/v1/projections'));
}

/** Whether a season is under way for the model, which names the AI option "Rest of Season". */
export async function restOfSeasonStatus(): Promise<RestOfSeasonStatusResponse> {
  return unwrap(api.GET('/api/v1/projection-model/rest-of-season/status'));
}
