import type { ModelBoardResponse } from '../../src/app/api/models/model-board-response';
import type { PlayerInjury } from '../../src/app/api/models/player-injury';
import type { SeededProjectionResponse } from '../../src/app/api/models/seeded-projection-response';
import type { Player } from '../../src/app/models/player.model';
import {
  goalieResponseToGoalie,
  skaterResponseToSkater,
} from '../../src/app/services/player-responses';
import type { operations } from '../api/schema';
import { api } from '../app-services';
import { unwrap } from '../http/http-error';

/**
 * The reads Angular's `ProjectionModelService` (`src/app/services/projection-model.service.ts`)
 * makes, and those of `PlayerService` beyond the whole pool (`projection-api.ts` has that one): a
 * slice of the pool for the starting-point preview, and who the rookies are and who is hurt, which
 * the editor's table marks. Over the typed client, with the same query, caching and mapping. The
 * model's own output, as opposed to a projection someone has saved: nothing here belongs to
 * anyone.
 */

type SeedQuery = NonNullable<operations['seed']['parameters']['query']>;

/**
 * Which of the model's lines: the whole season (`model`, the default) or what is left of the one
 * under way (`rest_of_season`), as `POST /api/v1/projections` names them.
 */
export type ModelLines = NonNullable<SeedQuery['source']>;

/** What to ask the model for. Everything it has, unless narrowed. */
export interface SeedParams {
  readonly season?: number;
  readonly skaterLimit?: number;
  readonly goalieLimit?: number;
  readonly source?: ModelLines;
}

/** How much of the pool to ask for: the top skaters by points, the top goalies by wins. */
export interface PlayerSliceLimits {
  readonly skaters: number;
  readonly goalies: number;
}

/**
 * Angular's `PlayerService.getPlayers(limits)`: only the top of the pool, the skaters and then the
 * goalies, as the app holds them. For a caller that draws a handful of rows; the editor takes the
 * whole pool (`getPlayers` in `projection-api.ts`), since it ranks every player.
 */
export async function getPlayerSlice(limits: PlayerSliceLimits): Promise<Player[]> {
  const [skaters, goalies] = await Promise.all([
    unwrap(api.GET('/api/v1/players/skaters', { params: { query: { limit: limits.skaters } } })),
    unwrap(api.GET('/api/v1/players/goalies', { params: { query: { limit: limits.goalies } } })),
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

/**
 * Angular's `PlayerService.getRookieIds()`: the ids of this season's rookies, or null when the
 * server cannot say, which is a different answer from nobody being one. A caller hides the marker
 * on null rather than showing every player as a veteran.
 */
export async function getRookieIds(): Promise<Set<number> | null> {
  const rookies = await unwrap(api.GET('/api/v1/players/rookies'));
  return rookies.known ? new Set(rookies.playerIds) : null;
}

/**
 * Angular's `PlayerService.getInjuries()`: who is hurt right now, by player id, or null when the
 * server cannot say — the same distinction the rookie list draws, and for the same reason: an
 * empty injury list and an unanswerable one would otherwise both read as a fit league.
 *
 * Unlike the rookie list this describes today rather than the season, and it is refreshed once a
 * night, so a stale copy marks recovered players as out.
 */
export async function getInjuries(): Promise<Map<number, PlayerInjury> | null> {
  const injuries = await unwrap(api.GET('/api/v1/players/injuries'));
  return injuries.known
    ? new Map(
        (injuries.players as unknown as PlayerInjury[]).map((injury) => [injury.playerId, injury]),
      )
    : null;
}

/**
 * The answers already asked for, keyed by what was asked, held for the life of the tab as
 * Angular's root service holds them (its comment says why a page open across the nightly sync is
 * not expected to notice). The request itself is held, so two callers asking at once share it.
 */
const asked = new Map<string, Promise<SeededProjectionResponse>>();

/**
 * Angular's `ProjectionModelService.seed`: the model's lines for the coming season, keyed by the
 * player pool's own ids, the same question answered from what the first ask returned. A failed
 * ask is not kept: the next caller asks again rather than being handed the error the first one
 * got. The limits take only the top of the board; the counts on the response still report the
 * whole of what the model reached.
 */
export function seed(params: SeedParams = {}): Promise<SeededProjectionResponse> {
  const key = keyOf(params);
  const held = asked.get(key);
  if (held) {
    return held;
  }
  const answer = unwrap(
    api.GET('/api/v1/projection-model/seed', {
      // In the order Angular's generated client writes them.
      params: {
        query: {
          season: params.season,
          source: params.source,
          skaterLimit: params.skaterLimit,
          goalieLimit: params.goalieLimit,
        },
      },
    }),
  ).catch((error: unknown) => {
    asked.delete(key);
    throw error;
  });
  asked.set(key, answer);
  return answer;
}

/**
 * Angular's `ProjectionModelService.board`: the rows a projection created from the model would
 * start with, as the server would write them now. Deliberately not held like {@link seed}: Create
 * reads the model and the pool fresh, so an answer kept across the nightly sync would preview a
 * board Create no longer makes. Premium only. `signal` lets a caller drop it, as Angular's
 * resource unsubscribing from the request aborted it.
 */
export async function modelBoard(
  source: ModelLines = 'model',
  signal?: AbortSignal,
): Promise<ModelBoardResponse> {
  return await unwrap(
    api.GET('/api/v1/projection-model/board', { params: { query: { source } }, signal }),
  );
}

/**
 * Field by field rather than by serialising the object, so two callers agree whatever order they
 * wrote the properties in.
 */
function keyOf(params: SeedParams): string {
  return `${params.source ?? ''}/${params.season ?? ''}/${params.skaterLimit ?? ''}/${params.goalieLimit ?? ''}`;
}
