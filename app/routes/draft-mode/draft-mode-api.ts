import type { LeagueDraftResponse } from '../../../src/app/api/models/league-draft-response';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';
import {
  createProjection,
  getPlayers,
  listAll,
  loadProjection,
  renameProjection,
  startDraft,
  updateProjection,
} from '../../projections/projection-api';

/** Angular's `YahooService.leagueDraft`: a Yahoo league's draft as it stands, over the typed client. */
export async function leagueDraft(leagueKey: string): Promise<LeagueDraftResponse> {
  return await unwrap(
    api.GET('/api/v1/yahoo/leagues/{leagueKey}/draft', { params: { path: { leagueKey } } }),
  );
}

/**
 * The calls Draft Mode makes: Angular's `ProjectionStorageService`, `PlayerService` and
 * `YahooService`, as far as the page uses them. One object, so the page reads them where it is
 * made and a spec stubs them here.
 */
export const draftModeCalls = {
  loadProjection,
  getPlayers,
  listAll,
  createProjection,
  startDraft,
  renameProjection,
  updateProjection,
  leagueDraft,
};

export type DraftModeCalls = typeof draftModeCalls;
