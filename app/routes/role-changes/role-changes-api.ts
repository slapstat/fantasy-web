import type { RoleChangeListResponse } from '../../../src/app/api/models/role-change-list-response';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';

/**
 * The call Angular's Role Changes page makes through the generated client itself (it has no
 * service), over the typed client. As Angular's `Api.invoke` it is a promise nobody aborts, so a
 * stretch the reader moved on from runs to its end.
 */

/** TanStack Query's keys for what the page reads. */
export const roleChangesKeys = {
  measured: (recentGames: number) => ['role-changes', recentGames] as const,
};

/** Every skater's ice over his club's last `recentGames` games against his baseline. */
export async function roleChanges(recentGames: number): Promise<RoleChangeListResponse> {
  return unwrap(api.GET('/api/v1/role-changes', { params: { query: { recentGames } } }));
}
