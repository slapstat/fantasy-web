import { FreeAgentListResponse } from '../api/models/free-agent-list-response';
import { FreeAgentResponse } from '../api/models/free-agent-response';
import { PlannerCrease } from '../api/models/planner-crease';
import {
  GOALIE_SCORING_STAT_KEYS,
  GOALIE_UTILITY_STAT_KEYS,
  SKATER_SCORING_STAT_KEYS,
  SKATER_UTILITY_STAT_KEYS,
} from '../models/stat-key.model';
import { Projection } from '../models/projection.model';

/**
 * One available player, shaped as a {@link Projection} so the same fantasy-points and z-score
 * engine that ranks a projection ranks these too — the league's own scoring settings decide who
 * is worth picking up, and nothing about that belongs on the server.
 */
export interface FreeAgent {
  projection: Projection;
  playerId: string;
  name: string;
  teamAbbrev?: string;
  positions: string[];
  availability: FreeAgentResponse['availability'];
  /** Games the player's club plays in the week, and the ones he is expected to dress for. */
  clubGames: number;
  expectedGames: number;
  /**
   * The stats the model gave a number for. The projection holds a zero for every other one, for
   * the ranking engine's sake, and a zero nobody projected must not be shown as his line.
   */
  projected: ReadonlySet<string>;
  /** Share of all Yahoo leagues that roster him, 0-100: on the admins' demo list only. */
  percentRostered?: number;
}

export interface FreeAgentWeek {
  players: FreeAgent[];
  /** Every club with a goalie among the players, its whole crease night by night. */
  creases: readonly PlannerCrease[];
}

/** The BFF's answer as the planner reads it: each player shaped as a projection. */
export function toWeek(answer: FreeAgentListResponse): FreeAgentWeek {
  return { players: answer.players.map(toFreeAgent), creases: answer.creases };
}

/**
 * A stat the projection does not carry is zero here rather than absent, because the ranking
 * engine works on complete stat lines. `gp` is the games the player is **expected** to play,
 * which is what a per-game view of a week should divide by.
 */
function statsFrom<K extends string>(
  keys: readonly K[],
  stats: Record<string, number>,
): Record<K, number> {
  return keys.reduce((line, key) => ({ ...line, [key]: stats[key] ?? 0 }), {} as Record<K, number>);
}

function toFreeAgent(player: FreeAgentResponse): FreeAgent {
  const skater = player.type === 'skater';
  // The ranking engine keys players by number, and the platforms number theirs. A player whose id
  // is not a number cannot be ranked against the rest, so he is given a stable negative key that
  // collides with nothing.
  const playerId = Number(player.playerId);
  return {
    playerId: player.playerId,
    name: player.name,
    teamAbbrev: player.teamAbbrev,
    positions: player.positions,
    availability: player.availability,
    clubGames: player.clubGames,
    expectedGames: player.expectedGames,
    projected: new Set(Object.keys(player.stats)),
    percentRostered: player.percentRostered ?? undefined,
    projection: {
      type: skater ? 'skater' : 'goalie',
      playerId: Number.isFinite(playerId) ? playerId : -1,
      stats: {
        scoring: statsFrom(
          skater ? SKATER_SCORING_STAT_KEYS : GOALIE_SCORING_STAT_KEYS,
          player.stats,
        ),
        utility: {
          ...statsFrom(skater ? SKATER_UTILITY_STAT_KEYS : GOALIE_UTILITY_STAT_KEYS, player.stats),
          gp: player.expectedGames,
        },
      },
    },
  };
}
