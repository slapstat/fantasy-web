import { Player } from '../../models/player.model';
import {
  GoalieScoringStats,
  PositionFilter,
  Projection,
  ScoredProjection,
  ScoringType,
  SkaterScoringStats,
  SortColumn,
  SortDirection,
} from '../../models/projection.model';
import { compareStatValues, statValueOf } from '../../models/sorting';
import {
  applyManualRanking,
  isHandRanked,
  ManualRanking,
  RankedPlayerType,
} from '../../models/manual-ranking';
import { skaterSlotCount } from '../../models/roster-slots';
import {
  GOALIE_SCORING_STAT_KEYS,
  ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
} from '../../models/stat-key.model';
import { RosterSlots } from '../../api/models/roster-slots';
import { DecimalStatKey } from '../projection-settings-section/model';
import { ProjectionCalculation } from '../../services/projection-calculation';
import { PositionFilterRules } from '../../services/position-filter';
import { PositionTiers, TierBadge, TierPosition, TierRules } from '../../services/tier';
import { matchesPlayerFilter } from '../../shared/player-picker/player-filter';

/** How many rows the table draws at first, and how many more each "Show more" adds. */
export const PLAYERS_PER_PAGE = 250;

/** A set with `member` taken out if it was in it, and put in if it was not. */
export function toggledSet<T>(members: ReadonlySet<T>, member: T): Set<T> {
  const next = new Set(members);
  if (!next.delete(member)) {
    next.add(member);
  }
  return next;
}

/** How the projection is scored, as the table holds it. */
export interface TableScoring {
  readonly statWeights: Record<ScoringStatKey, number>;
  readonly activeScoringColumns: ReadonlySet<ScoringStatKey>;
  readonly scoringType: ScoringType;
  readonly leagueSize: number;
  readonly rosterSlots: RosterSlots;
  readonly minGoalieGames: number;
  readonly manualRanking: ManualRanking;
}

/** What the rows are narrowed to by the toolbar's filters, after the ordering. */
export interface TableFilters {
  readonly position: PositionFilter;
  readonly team: string;
  /** This season's rookies, or null while unknown. */
  readonly rookieIds: ReadonlySet<number> | null;
  readonly rookiesOnly: boolean;
  /** The added players the owner has not acknowledged, or null when there are none. */
  readonly newPlayerIds: ReadonlySet<number> | null;
  readonly newPlayersOnly: boolean;
}

/** What the tiers are worked out over. */
export interface TableTierInput {
  readonly scored: readonly ScoredProjection[];
  readonly players: Map<number, Player>;
  readonly scoringType: ScoringType;
  readonly leagueSize: number;
  readonly rosterSlots: RosterSlots;
}

/**
 * The projections table's arithmetic: how the rows are rounded, scored, sorted, narrowed, ranked
 * and tiered. Framework-free, so Angular's `PlayerProjectionsTableComponent` and React's
 * `PlayerProjectionsTable` work the table out through the same code; each method's comment is
 * the one the Angular component carried.
 */
export class ProjectionsTableRows {
  constructor(
    private readonly projectionCalculation: ProjectionCalculation,
    private readonly positionFilter: PositionFilterRules,
    private readonly tierRules: TierRules,
  ) {}

  roundStat(value: number, key: DecimalStatKey, decimals: Record<DecimalStatKey, number>): number {
    return parseFloat(value.toFixed(decimals[key]));
  }

  /**
   * The rows as they are scored: every stat at the precision its column shows, so the ranking
   * agrees with the numbers on screen. It depends on the projections and the decimal settings
   * and on nothing else, which is why it is computed apart from the scoring — picking a column
   * re-scores the pool, and re-rounding it at the same time would be a second walk over every
   * player for a set of numbers that cannot have changed.
   */
  roundedProjections(
    projections: readonly Projection[],
    decimals: Record<DecimalStatKey, number>,
  ): Projection[] {
    return projections.map((pp) => {
      if (pp.type === 'skater') {
        const roundedScoring: SkaterScoringStats = { ...pp.stats.scoring };
        SKATER_SCORING_STAT_KEYS.forEach((key) => {
          roundedScoring[key] = this.roundStat(roundedScoring[key], key, decimals);
        });
        return { ...pp, stats: { ...pp.stats, scoring: roundedScoring } };
      }
      const roundedScoring: GoalieScoringStats = { ...pp.stats.scoring };
      GOALIE_SCORING_STAT_KEYS.forEach((key) => {
        roundedScoring[key] = this.roundStat(roundedScoring[key], key, decimals);
      });
      return { ...pp, stats: { ...pp.stats, scoring: roundedScoring } };
    });
  }

  scoredProjections(
    projections: readonly Projection[],
    roundedProjections: readonly Projection[],
    scoring: TableScoring,
  ): ScoredProjection[] {
    const { statWeights, activeScoringColumns } = scoring;
    const activeColumns = activeScoringColumns as Set<ScoringStatKey>;

    const fantasyPoints = roundedProjections.map((pp) =>
      pp.type === 'skater'
        ? this.projectionCalculation.computeSkaterTotalPoints(
            pp.stats.scoring,
            statWeights,
            activeColumns,
          )
        : this.projectionCalculation.computeGoalieTotalPoints(
            pp.stats.scoring,
            statWeights,
            activeColumns,
          ),
    );

    const roster = scoring.rosterSlots;
    const teams = scoring.leagueSize;
    const skaterPoolSize = teams * skaterSlotCount(roster);
    const goaliePoolSize = teams * roster.g;
    const zScores = this.projectionCalculation.computeZScores(
      roundedProjections as Projection[],
      activeColumns,
      skaterPoolSize,
      goaliePoolSize,
    );

    const isCategory = scoring.scoringType === 'category';
    const minGames = scoring.minGoalieGames;

    // The hand ranking lands here rather than in the sort, so everything read off the scores
    // follows it: the rank column, the overall rank in brackets, a share, the draft board.
    return applyManualRanking(
      projections.map((projection, i) => ({
        projection,
        score: { fantasyPoints: fantasyPoints[i], zScore: zScores[i] },
        qualified: this.isQualified(projection, isCategory, minGames),
      })),
      scoring.manualRanking,
      scoring.scoringType,
    );
  }

  private isQualified(projection: Projection, isCategory: boolean, minGames: number): boolean {
    if (!isCategory || projection.type !== 'goalie') {
      return true;
    }
    return projection.stats.utility.gp >= minGames;
  }

  /** Every player has a summary value, so this one never resolves to null. */
  summaryValueResolver(scoringType: ScoringType): (scoredProjection: ScoredProjection) => number {
    return scoringType === 'points'
      ? (scoredProjection) => scoredProjection.score.fantasyPoints
      : (scoredProjection) => scoredProjection.score.zScore;
  }

  private sortValueResolver(
    column: Exclude<SortColumn, 'name'>,
    scoringType: ScoringType,
  ): (scoredProjection: ScoredProjection) => number | null {
    if (column === 'summary') {
      return this.summaryValueResolver(scoringType);
    }
    return (scoredProjection) => statValueOf(scoredProjection.projection, column);
  }

  /** The scored rows in the order the table is sorted by, ties by fantasy value. */
  sorted(
    scored: readonly ScoredProjection[],
    column: SortColumn,
    direction: SortDirection,
    scoringType: ScoringType,
    players: Map<number, Player>,
  ): ScoredProjection[] {
    const sign = direction === 'asc' ? 1 : -1;
    const summaryValueOf = this.summaryValueResolver(scoringType);
    const tieBreak = (a: ScoredProjection, b: ScoredProjection): number =>
      summaryValueOf(b) - summaryValueOf(a);

    if (column === 'name') {
      const nameOf = (scoredProjection: ScoredProjection): string =>
        players.get(scoredProjection.projection.playerId)?.name ?? '';
      return [...scored].sort((a, b) => {
        const primary = sign * nameOf(a).localeCompare(nameOf(b));
        return primary !== 0 ? primary : tieBreak(a, b);
      });
    }

    const valueOf = this.sortValueResolver(column, scoringType);
    const demoteUnqualified = column === 'summary';
    return [...scored].sort((a, b) => {
      if (demoteUnqualified && a.qualified !== b.qualified) {
        return a.qualified ? -1 : 1;
      }
      const primary = compareStatValues(valueOf(a), valueOf(b), sign);
      // Ties fall back to fantasy value (desc) so equal-stat players stay meaningfully ordered.
      return primary !== 0 ? primary : tieBreak(a, b);
    });
  }

  /**
   * The sorted rows the toolbar's filters leave. Holding a row and being able to draw it are
   * different things: a row whose player is not in the pool has no name, team or headshot to
   * render, and reading them threw. Skipping it here rather than discarding it at load keeps the
   * data intact while never rendering a blank.
   */
  filtered(
    sorted: readonly ScoredProjection[],
    players: Map<number, Player>,
    filters: TableFilters,
    allPlayers: readonly Player[],
  ): ScoredProjection[] {
    const byPosition = sorted.filter(
      (sp) =>
        players.has(sp.projection.playerId) &&
        this.positionFilter.matches(sp.projection, players, filters.position),
    );
    return this.narrowed(byPosition, players, filters, allPlayers);
  }

  /**
   * The rows in the order they had when a row was focused, so the row being edited does not run
   * off from under the cursor as its numbers change its place.
   */
  inLockedOrder(
    scored: readonly ScoredProjection[],
    lockedOrder: readonly number[],
    players: Map<number, Player>,
    filters: TableFilters,
    allPlayers: readonly Player[],
  ): ScoredProjection[] {
    const lockedProjections = lockedOrder.map((playerId) =>
      scored.find((sp) => sp.projection.playerId === playerId)!,
    );
    const byPosition = lockedProjections.filter((sp) =>
      this.positionFilter.matches(sp.projection, players, filters.position),
    );
    return this.narrowed(byPosition, players, filters, allPlayers);
  }

  private narrowed(
    scored: ScoredProjection[],
    players: Map<number, Player>,
    filters: TableFilters,
    allPlayers: readonly Player[],
  ): ScoredProjection[] {
    return this.filterByNew(
      this.filterByRookie(this.filterByTeam(scored, players, filters.team), filters),
      filters,
      allPlayers,
    );
  }

  private filterByRookie(scored: ScoredProjection[], filters: TableFilters): ScoredProjection[] {
    const rookies = filters.rookieIds;
    if (!filters.rookiesOnly || !rookies) {
      return scored;
    }
    return scored.filter((sp) => rookies.has(sp.projection.playerId));
  }

  /** Only narrow when there is someone to narrow to. */
  newPlayersAvailable(
    newPlayerIds: ReadonlySet<number> | null,
    players: readonly Player[],
  ): boolean {
    return !!newPlayerIds && players.some((player) => newPlayerIds.has(player.id));
  }

  private filterByNew(
    scored: ScoredProjection[],
    filters: TableFilters,
    allPlayers: readonly Player[],
  ): ScoredProjection[] {
    if (!filters.newPlayersOnly || !this.newPlayersAvailable(filters.newPlayerIds, allPlayers)) {
      return scored;
    }
    const ids = filters.newPlayerIds!;
    return scored.filter((sp) => ids.has(sp.projection.playerId));
  }

  private filterByTeam(
    scored: ScoredProjection[],
    players: Map<number, Player>,
    team: string,
  ): ScoredProjection[] {
    if (team === 'ALL') {
      return scored;
    }
    return scored.filter((sp) => players.get(sp.projection.playerId)?.teamAbbrev === team);
  }

  /** Only offer the filter when there is something to filter to. */
  rookiesAvailable(rookies: ReadonlySet<number> | null, players: readonly Player[]): boolean {
    return !!rookies && players.some((player) => rookies.has(player.id));
  }

  /** The teams the pool has players on, for the team filter. */
  availableTeams(players: readonly Player[]): string[] {
    const teams = new Set<string>();
    for (const player of players) {
      if (player.teamAbbrev) {
        teams.add(player.teamAbbrev);
      }
    }
    return [...teams].sort((a, b) => a.localeCompare(b));
  }

  /** The rows the search box leaves: its words, or the players ticked in its list. */
  searched(
    scored: ScoredProjection[],
    term: string,
    pickedPlayerIds: readonly number[],
    players: Map<number, Player>,
  ): ScoredProjection[] {
    const picked = new Set(pickedPlayerIds);
    if (!term.trim() && picked.size === 0) {
      return scored;
    }
    return scored.filter((sp) =>
      matchesPlayerFilter(
        sp.projection.playerId,
        players.get(sp.projection.playerId)!.name,
        term,
        picked,
      ),
    );
  }

  /**
   * Where each player sits in the ranking itself: by fantasy points in a points league and by
   * z-score in a category one, with the goalies below the games minimum kept last exactly as the
   * summary column keeps them.
   *
   * <p>Deliberately not the order on screen. This is the number in brackets beside a row's place
   * on screen, and it only reads as "and 7th overall" if it is counted off the ranking. Counted
   * off the arrangement, sorting the wingers by hits printed each player's place in a list of
   * hitters instead.
   */
  overallRanks(
    scored: readonly ScoredProjection[],
    players: Map<number, Player>,
    scoringType: ScoringType,
  ): Map<number, number> {
    const summaryValueOf = this.summaryValueResolver(scoringType);
    const ranked = scored
      .filter((sp) => players.has(sp.projection.playerId))
      .sort((a, b) => {
        if (a.qualified !== b.qualified) {
          return a.qualified ? -1 : 1;
        }
        return summaryValueOf(b) - summaryValueOf(a);
      });
    return new Map(ranked.map((sp, index) => [sp.projection.playerId, index + 1]));
  }

  positionRanks(filteredAndSorted: readonly ScoredProjection[]): Map<number, number> {
    return new Map(filteredAndSorted.map((sp, i) => [sp.projection.playerId, i + 1]));
  }

  /**
   * The player type whose own places the # column is currently showing, if any: the rows are that
   * whole type, it is hand ranked, and they are in ranking order. Only then is the number beside a
   * player the number someone would type to move him, so only then is the column an input.
   *
   * Measured off the rows rather than by asking each filter, so a filter added later is covered by
   * having narrowed the table, the same way `showsOverallRank` is.
   */
  rankableType(
    shown: readonly ScoredProjection[],
    scored: readonly ScoredProjection[],
    sortColumn: SortColumn,
    sortDirection: SortDirection,
    manualRanking: ManualRanking,
  ): RankedPlayerType | null {
    if (sortColumn !== 'summary' || sortDirection !== 'desc') {
      return null;
    }
    const type = shown[0]?.projection.type;
    if (!type || !isHandRanked(manualRanking, type)) {
      return null;
    }
    let total = 0;
    for (const entry of scored) {
      if (entry.projection.type === type) {
        total += 1;
      }
    }
    return shown.length === total && shown.every((sp) => sp.projection.type === type) ? type : null;
  }

  /**
   * The pool in value order, whatever the table is sorted by. Tiers are a property of the
   * projection, not of the current view, so sorting the table by hits must not re-cut them.
   * Matches ProjectionRankingService.rankOverall's order (qualified first, then value).
   */
  rankedByValue(scored: readonly ScoredProjection[], scoringType: ScoringType): ScoredProjection[] {
    const valueOf = this.summaryValueResolver(scoringType);
    return [...scored].sort((first, second) => {
      if (first.qualified !== second.qualified) {
        return first.qualified ? -1 : 1;
      }
      return valueOf(second) - valueOf(first);
    });
  }

  /**
   * Tier lists per position, from the table's own scoring so an edit moves a player between tiers
   * as soon as it lands. Empty while the feature is off, which leaves every chip and divider out.
   */
  tiers(input: TableTierInput, tiersEnabled: boolean): Map<TierPosition, PositionTiers> {
    if (!tiersEnabled) {
      return new Map();
    }
    return this.tierRules.tiersByPosition({
      ranked: this.rankedByValue(input.scored, input.scoringType),
      players: input.players,
      scoringType: input.scoringType,
      leagueSize: input.leagueSize,
      rosterSlots: input.rosterSlots,
    });
  }

  /** A tier chip per visible player, for the filtered position or else his strongest one. */
  tierBadges(
    tiers: Map<TierPosition, PositionTiers>,
    positionFilter: PositionFilter,
    visible: readonly ScoredProjection[],
  ): Map<number, TierBadge> {
    if (tiers.size === 0) {
      return new Map();
    }
    const position = this.tierRules.tierPositionForFilter(positionFilter);
    const badges = new Map<number, TierBadge>();
    for (const scoredProjection of visible) {
      const playerId = scoredProjection.projection.playerId;
      const badge = this.tierRules.badgeFor(playerId, tiers, position);
      if (badge) {
        badges.set(playerId, badge);
      }
    }
    return badges;
  }

  /**
   * Which visible rows open a new tier, keyed by player. A divider only means anything when the
   * rows below it are that position's ranked list and nothing else: any other sort, a team filter
   * or a search leaves gaps in the order, and a line drawn across those would claim a cliff that
   * is not on screen.
   */
  tierDividers(
    tiers: Map<TierPosition, PositionTiers>,
    view: {
      readonly positionFilter: PositionFilter;
      readonly sortColumn: SortColumn;
      readonly sortDirection: SortDirection;
      readonly team: string;
      readonly term: string;
      readonly pickedPlayerIds: readonly number[];
    },
    visible: readonly ScoredProjection[],
  ): Map<number, number> {
    const position = this.tierRules.tierPositionForFilter(view.positionFilter);
    const orderedByValue = view.sortColumn === 'summary' && view.sortDirection === 'desc';
    if (
      tiers.size === 0 ||
      position === null ||
      !orderedByValue ||
      view.team !== 'ALL' ||
      view.term.trim() !== '' ||
      view.pickedPlayerIds.length > 0
    ) {
      return new Map();
    }
    const tierByPlayerId = tiers.get(position)!.tierByPlayerId;
    const dividers = new Map<number, number>();
    let previous: number | null = null;
    for (const scoredProjection of visible) {
      const tier = tierByPlayerId.get(scoredProjection.projection.playerId);
      if (tier !== undefined && tier !== previous) {
        dividers.set(scoredProjection.projection.playerId, tier);
      }
      previous = tier ?? null;
    }
    return dividers;
  }
}
