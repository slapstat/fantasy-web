import type { ProjectionData } from '../../src/app/api/models/projection-data';
import type { ProjectionResponse } from '../../src/app/api/models/projection-response';
import type { ProjectionSummaryResponse } from '../../src/app/api/models/projection-summary-response';
import type { CreateProjectionRequest } from '../../src/app/api/models/create-projection-request';
import type { ShareLinkResponse } from '../../src/app/api/models/share-link-response';
import type { UpdateProjectionRequest } from '../../src/app/api/models/update-projection-request';
import type { SharedPlayer } from '../../src/app/api/models/shared-player';
import type { SharedProjectionResponse } from '../../src/app/api/models/shared-projection-response';
import type { Player } from '../../src/app/models/player.model';
import {
  goalieResponseToGoalie,
  skaterResponseToSkater,
} from '../../src/app/services/player-responses';
import { api } from '../app-services';
import { unwrap } from '../http/http-error';

/**
 * The calls Angular's `ProjectionStorageService` and `PlayerService` make for the pages React
 * serves, over the typed client, with the same filtering and mapping. The types are Angular's
 * generated models, which the framework-free modules these feed (`projection-serializer-core.ts`,
 * `projection-share-rows.ts`) are written against; both clients are generated from one spec.
 */

/** TanStack Query's keys for what these read. */
export const projectionKeys = {
  /** The account's projections, drafts left out, as every list of them shows. */
  editable: ['projections', 'editable'] as const,
  /** Boards and drafts together, as the draft picker lists them. */
  all: ['projections', 'all'] as const,
};

/** The projections as the pages list them: most recently updated first. */
export function newestFirst(
  projections: readonly ProjectionSummaryResponse[],
): ProjectionSummaryResponse[] {
  return [...projections].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

/** Boards and drafts together: Angular's `ProjectionStorageService.listAll`, which /draft reads. */
export async function listAll(): Promise<ProjectionSummaryResponse[]> {
  return unwrap(api.GET('/api/v1/projections'));
}

/** Every projection the account holds that the editor opens: its drafts are listed on /draft. */
export async function listEditable(): Promise<ProjectionSummaryResponse[]> {
  const projections = (await unwrap(
    api.GET('/api/v1/projections'),
  )) as unknown as ProjectionSummaryResponse[];
  return projections.filter((projection) => projection.kind !== 'draft');
}

export async function loadProjection(id: string): Promise<ProjectionResponse> {
  return await unwrap(api.GET('/api/v1/projections/{id}', { params: { path: { id } } }));
}

export async function createProjection(
  request: CreateProjectionRequest,
): Promise<ProjectionResponse> {
  return await unwrap(
    api.POST('/api/v1/projections', {
      body: request as unknown as { name: string; data: never },
    }),
  );
}

export async function updateProjection(
  id: string,
  request: UpdateProjectionRequest,
): Promise<ProjectionResponse> {
  return await unwrap(
    api.PUT('/api/v1/projections/{id}', {
      params: { path: { id } },
      body: request as unknown as { name: string; data: never },
    }),
  );
}

/**
 * Angular's `startDraft`, whose comment says why only the draft's own league and setup are sent:
 * the server copies the board's rows, and without a `name` takes the board's.
 */
export async function startDraft(
  boardId: string,
  data: ProjectionData,
  name?: string,
): Promise<ProjectionResponse> {
  return await unwrap(
    api.POST('/api/v1/projections/{id}/drafts', {
      params: { path: { id: boardId } },
      body: { data, name } as unknown as { data: never },
    }),
  );
}

/**
 * Angular's `renameProjection`: renames a board or a draft without sending the board. `derived` is
 * false for a name the user typed, which the server refuses with 409 where another row holds it.
 */
export async function renameProjection(
  id: string,
  name: string,
  derived = false,
): Promise<ProjectionSummaryResponse> {
  return unwrap(
    api.PUT('/api/v1/projections/{id}/name', {
      params: { path: { id } },
      body: { name, derived },
    }),
  );
}

export async function deleteProjection(id: string): Promise<void> {
  await unwrap(
    api.DELETE('/api/v1/projections/{id}', {
      params: { path: { id } },
      headers: { Accept: '*/*' },
      parseAs: 'text',
    }),
  );
}

/** A follow of a shared projection, and whether it was one the account already held. */
export interface FollowResult {
  readonly projection: ProjectionResponse;
  /** The BFF answers 200 for a follow it already had, 201 for a new one. */
  readonly alreadyFollowed: boolean;
}

/** Angular's `followShare`, whose comment says what a follow is. */
export async function followShare(token: string): Promise<FollowResult> {
  const call = api.POST('/api/v1/projections/imports', { body: { token } });
  const projection = await unwrap(call);
  const { response } = await call;
  return { projection, alreadyFollowed: response.status === 200 };
}

/**
 * Angular's `copyFromShare`: the user's own copy of what the share publishes now. With
 * `seenUpdatedAt`, the stamp of the board the reader saw, a board its author has changed since is
 * refused (412) instead of copied.
 */
export async function copyFromShare(
  token: string,
  seenUpdatedAt?: string,
): Promise<ProjectionResponse> {
  return await unwrap(api.POST('/api/v1/projections/copies', { body: { token, seenUpdatedAt } }));
}

/** Angular's `loadShared`: a published board, for anyone who holds its link; 404 once withdrawn. */
export async function loadShared(token: string): Promise<SharedProjectionResponse> {
  return await unwrap(api.GET('/api/v1/shared/{token}', { params: { path: { token } } }));
}

/** Angular's `PlayerService.getPlayers()`: every skater, then every goalie, as the app holds them. */
export async function getPlayers(): Promise<Player[]> {
  const [skaters, goalies] = await Promise.all([
    unwrap(api.GET('/api/v1/players/skaters')),
    unwrap(api.GET('/api/v1/players/goalies')),
  ]);
  return [
    ...(skaters as unknown as Parameters<typeof skaterResponseToSkater>[0][]).map(
      skaterResponseToSkater,
    ),
    ...(goalies as unknown as Parameters<typeof goalieResponseToGoalie>[0][]).map(
      goalieResponseToGoalie,
    ),
  ];
}

/** Read by the serializer, typed as Angular's model. */
export type { ProjectionData };

/** The share link of one of the account's projections; 404 for one never shared. */
export async function getShare(projectionId: string): Promise<ShareLinkResponse> {
  return await unwrap(
    api.GET('/api/v1/projections/{id}/share', { params: { path: { id: projectionId } } }),
  );
}

/** Publishes the projection's board, or publishes it again under the link it already has. */
export async function shareProjection(
  projectionId: string,
  players: SharedPlayer[],
): Promise<ShareLinkResponse> {
  return await unwrap(
    api.PUT('/api/v1/projections/{id}/share', {
      params: { path: { id: projectionId } },
      body: { players } as never,
    }),
  );
}
