import type { DraftAnalysisResponse } from '../../../src/app/api/models/draft-analysis-response';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';

/**
 * The call Angular's `DraftAnalysisService` makes, over the typed client. As Angular's
 * `Api.invoke` it is a promise nobody aborts, so a league the reader moved on from is read to its
 * end.
 */

/** TanStack Query's keys for what the page reads. */
export const draftAnalysisKeys = {
  /** No league picked is a key of its own, which nothing is fetched under. */
  yahoo: (leagueKey: string | null) => ['draft-analysis', 'yahoo', leagueKey] as const,
};

/**
 * Grades a Yahoo league's draft. The league key is the whole of what goes out: the picks, the
 * teams and the scoring settings are read from Yahoo server-side, as Team Power Rankings reads
 * them.
 */
export async function yahooDraftAnalysis(leagueKey: string): Promise<DraftAnalysisResponse> {
  return unwrap(
    api.GET('/api/v1/draft-analysis/yahoo/{leagueKey}', { params: { path: { leagueKey } } }),
  );
}
