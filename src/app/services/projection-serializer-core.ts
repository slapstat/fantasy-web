import { ProjectionData } from '../api/models/projection-data';
import { PlayerProjection as ApiPlayerProjection } from '../api/models/player-projection';
import { GoalieUtilityStats, Projection, SkaterUtilityStats } from '../models/projection.model';
import {
  GOALIE_SCORING_STAT_KEYS,
  GoalieScoringStatKey,
  ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
  SkaterScoringStatKey,
  SkaterUtilityStatKey,
} from '../models/stat-key.model';
import {
  DEFAULT_DECIMAL_SETTINGS,
  ScaleConfig,
} from '../draft-projection/projection-settings-section/model';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_STAT_WEIGHTS,
} from '../draft-projection/projection-defaults';
import { DraftState } from '../api/models/draft-state';
import { PositionOverride } from '../api/models/position-override';
import { PositionOverrides } from '../models/position-override';
import { SKATER_POSITIONS, SkaterPosition } from '../models/position.model';
import { ProjectionState } from './projection-serializer';
import {
  hasAnyRanking,
  ManualRanking,
  PlayerTypeRanking,
  PROJECTED_RANKING,
} from '../models/manual-ranking';
import { ManualRanking as ApiManualRanking } from '../api/models/manual-ranking';
import { PlayerTypeRanking as ApiPlayerTypeRanking } from '../api/models/player-type-ranking';

function toApiRanking(ranking: PlayerTypeRanking): ApiPlayerTypeRanking {
  return {
    mode: ranking.mode,
    // Kept even while the type ranks by its projections: the order is work the owner did, and
    // turning it off to see the projected board should not be the way to lose it.
    order: ranking.order.length ? [...ranking.order] : undefined,
  };
}

function fromApiRanking(ranking: ApiManualRanking | undefined): ManualRanking {
  if (!ranking) {
    return PROJECTED_RANKING;
  }
  return {
    skater: { mode: ranking.skater.mode, order: ranking.skater.order ?? [] },
    goalie: { mode: ranking.goalie.mode, order: ranking.goalie.order ?? [] },
  };
}

/**
 * A stat line holding every key the app knows about today, zero-filling the ones a stored
 * projection predates.
 *
 * <p>Projections are saved as whatever the stat vocabulary was on the day they were written, so
 * one saved before hat tricks and shifts existed carries neither. The types claim a complete
 * record, and the table trusts that — it rounds every key, so a missing one threw and took the
 * whole table down. Old projections are the normal case, not an edge case, so the shape is
 * completed here at the boundary rather than guarded at each of the places that read it.
 */
function everyStat<K extends SkaterScoringStatKey | GoalieScoringStatKey>(
  keys: readonly K[],
  stored: { [key: string]: number },
): Record<K, number> {
  const complete = {} as Record<K, number>;
  keys.forEach((key) => (complete[key] = stored[key] ?? 0));
  return complete;
}

/**
 * A projection's state to and from what the API stores. Framework-free, so React's pages save and
 * read boards the same way; Angular injects it as `ProjectionSerializerService`.
 */
export class ProjectionSerializer {
  toProjectionData(state: ProjectionState): ProjectionData {
    const scaleSettings: { [key: string]: { scale: boolean; scalableStats: string[] } } = {};
    for (const [key, config] of Object.entries(state.scaleSettings)) {
      scaleSettings[key] = { scale: config.scale, scalableStats: [...config.scalableStats] };
    }
    return {
      settings: {
        scoringType: state.scoringType,
        statWeights: { ...state.statWeights },
        activeScoringColumns: [...state.activeScoringColumns],
        activeUtilityColumns: [...state.activeUtilityColumns],
        scaleSettings,
        decimalSettings: { ...state.decimalSettings },
        useDefaultDecimals: state.useDefaultDecimals,
        leagueSize: state.scoringType === 'category' ? state.leagueSize : undefined,
        // Roster slots drive the draft's roster (and the draft-setup editor) for both league
        // types, so they must persist regardless of scoring basis — unlike leagueSize /
        // minGoalieGames, which only matter for category ranking.
        rosterSlots: { ...state.rosterSlots },
        minGoalieGames: state.scoringType === 'category' ? state.minGoalieGames : undefined,
        yahooSync: state.yahooSync ?? undefined,
        espnSync: state.espnSync ?? undefined,
        lastEspnLeagueId: state.lastEspnLeagueId ?? undefined,
        playerBasis: state.playerBasis ?? undefined,
        playerPoolSyncedAt: state.playerPoolSyncedAt ?? undefined,
        // Absent once acknowledged, which is how the server learns the owner has seen them.
        unacknowledgedNewPlayerIds: state.unacknowledgedNewPlayerIds.length
          ? [...state.unacknowledgedNewPlayerIds]
          : undefined,
        // Absent until the owner has said something about the order, so a projection nobody has
        // ranked by hand saves the payload it always did.
        manualRanking: hasAnyRanking(state.manualRanking)
          ? {
              skater: toApiRanking(state.manualRanking.skater),
              goalie: toApiRanking(state.manualRanking.goalie),
            }
          : undefined,
      },
      players: state.playerProjections.map((projection) => ({
        playerId: projection.playerId,
        type: projection.type,
        stats: {
          utility: { ...(projection.stats.utility as Record<string, number>) },
          scoring: { ...(projection.stats.scoring as Record<string, number>) },
        },
      })),
      draft: state.draft ? this.cloneDraft(state.draft) : undefined,
      // Sorted rather than left in the order the owner happened to click, so that toggling a
      // player off and back on does not look like a change to the autosave, which compares the
      // serialised payload against the last one it saved.
      positionOverrides: [...state.positionOverrides.entries()]
        .sort(([a], [b]) => a - b)
        .map(([playerId, positions]) => ({ playerId, positions: [...positions] })),
    };
  }

  /**
   * The stored ranking as the app holds it. Public because Draft Mode ranks a board from the
   * projection's data without rebuilding the whole editor state around it.
   */
  manualRankingFrom(ranking: ApiManualRanking | undefined): ManualRanking {
    return fromApiRanking(ranking);
  }

  fromProjectionData(data: ProjectionData): ProjectionState {
    const scaleSettings = {} as Record<SkaterUtilityStatKey, ScaleConfig>;
    for (const [key, config] of Object.entries(data.settings.scaleSettings)) {
      scaleSettings[key as SkaterUtilityStatKey] = {
        scale: config.scale,
        scalableStats: new Set(config.scalableStats as ScoringStatKey[]),
      };
    }
    return {
      scoringType: data.settings.scoringType,
      statWeights: { ...DEFAULT_STAT_WEIGHTS, ...data.settings.statWeights },
      activeScoringColumns: new Set(data.settings.activeScoringColumns as ScoringStatKey[]),
      activeUtilityColumns: new Set(data.settings.activeUtilityColumns as SkaterUtilityStatKey[]),
      scaleSettings,
      decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, ...data.settings.decimalSettings },
      useDefaultDecimals: data.settings.useDefaultDecimals,
      leagueSize: data.settings.leagueSize ?? DEFAULT_LEAGUE_SIZE,
      rosterSlots: data.settings.rosterSlots ?? { ...DEFAULT_ROSTER_SLOTS },
      minGoalieGames: data.settings.minGoalieGames ?? DEFAULT_MIN_GOALIE_GAMES,
      yahooSync: data.settings.yahooSync ?? null,
      espnSync: data.settings.espnSync ?? null,
      // Projections synced before this was recorded fall back to the stamp's own id.
      lastEspnLeagueId: data.settings.lastEspnLeagueId ?? data.settings.espnSync?.leagueId ?? null,
      playerBasis: data.settings.playerBasis ?? null,
      playerPoolSyncedAt: data.settings.playerPoolSyncedAt ?? null,
      unacknowledgedNewPlayerIds: data.settings.unacknowledgedNewPlayerIds ?? [],
      manualRanking: fromApiRanking(data.settings.manualRanking),
      draft: this.sanitizeDraft(data.draft),
      positionOverrides: this.toPositionOverrides(data.positionOverrides),
      playerProjections: data.players.map((player) => this.toProjection(player)),
    };
  }

  /**
   * One player row, as the app models it. Public because the projection model returns its
   * lines in the same shape a saved projection stores them, and both should be read one way.
   */
  toProjection(player: ApiPlayerProjection): Projection {
    if (player.type === 'skater') {
      return {
        type: 'skater',
        playerId: player.playerId,
        stats: {
          utility: player.stats.utility as SkaterUtilityStats,
          scoring: everyStat(SKATER_SCORING_STAT_KEYS, player.stats.scoring),
        },
      };
    }
    return {
      type: 'goalie',
      playerId: player.playerId,
      stats: {
        utility: player.stats.utility as GoalieUtilityStats,
        scoring: everyStat(GOALIE_SCORING_STAT_KEYS, player.stats.scoring),
      },
    };
  }

  /**
   * A stored projection can predate the field, and an override can outlive the player it was
   * written for or name a position the app no longer knows — none of which is worth losing the
   * whole projection over, so anything unreadable is simply dropped.
   */
  private toPositionOverrides(stored: PositionOverride[] | undefined): PositionOverrides {
    const overrides = new Map<number, readonly SkaterPosition[]>();
    for (const override of stored ?? []) {
      const positions = (override.positions ?? []).filter((position) =>
        SKATER_POSITIONS.includes(position),
      );
      if (positions.length > 0) {
        overrides.set(override.playerId, positions);
      }
    }
    return overrides;
  }

  private cloneDraft(draft: DraftState): DraftState {
    return {
      teams: draft.teams.map((team) => ({ ...team })),
      order: [...draft.order],
      picks: draft.picks.map((pick) => ({ ...pick })),
      // Carry the finished marker through every save/load round-trip; omit the key entirely
      // while the draft is still in progress so the persisted JSON stays minimal.
      ...(draft.finishedAt ? { finishedAt: draft.finishedAt } : {}),
      // The league the draft is ranked by. The editor saves the draft back with every autosave,
      // so a copy that left this out would quietly hand the draft back to the projection's league.
      ...(draft.settings ? { settings: structuredClone(draft.settings) } : {}),
      // Whether the board was left following its league's draft; kept only while it is on.
      ...(draft.following ? { following: true } : {}),
    };
  }

  private sanitizeDraft(raw: DraftState | undefined): DraftState | null {
    if (!raw || !Array.isArray(raw.teams) || raw.teams.length === 0) {
      return null;
    }
    if (!Array.isArray(raw.order) || !Array.isArray(raw.picks)) {
      return null;
    }
    if (raw.teams.filter((team) => team.mine).length !== 1) {
      return null;
    }
    const ids = new Set(raw.teams.map((team) => team.id));
    if (new Set(raw.order).size !== ids.size || !raw.order.every((id) => ids.has(id))) {
      return null;
    }
    if (!raw.picks.every((pick) => ids.has(pick.teamId))) {
      return null;
    }
    return this.cloneDraft(raw);
  }
}
