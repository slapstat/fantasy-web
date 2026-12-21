import { Player } from '../../models/player.model';
import {
  ActiveColumns,
  PositionFilter,
  Projection,
  ScoredProjection,
  ScoringType,
  SortColumn,
  SortDirection,
} from '../../models/projection.model';
import { skaterSlotCount } from '../../models/roster-slots';
import { compareStatValues, statValueOf } from '../../models/sorting';
import {
  GOALIE_SCORING_STAT_KEYS,
  ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
  StatKey,
} from '../../models/stat-key.model';
import { RosterSlots } from '../../api/models/roster-slots';
import { DecimalStatKey } from '../../draft-projection/projection-settings-section/model';
import { ProjectionCalculation } from '../../services/projection-calculation';
import { PositionFilterRules } from '../../services/position-filter';
import { StatInfo } from '../../services/stat-info';
import { HotPlayer } from '../../services/whos-hot-splits';
import { matchesPlayerFilter, PickablePlayer } from '../../shared/player-picker/player-filter';

/** How many rows the leaderboard draws at first, and how many more each "Show more" adds. */
export const PLAYERS_PER_PAGE = 100;

/** A stat the player cannot have: the dash the editor, the planner and Draft Mode draw too. */
export const NOT_APPLICABLE = '—';

export interface RankedPlayer extends ScoredProjection {
  hot: HotPlayer;
}

/** How the synced league ranks the board, as the table is handed it. */
export interface LeagueRanking {
  readonly statWeights: Record<ScoringStatKey, number>;
  readonly activeColumns: ActiveColumns;
  readonly scoringType: ScoringType;
  readonly leagueSize: number;
  readonly rosterSlots: RosterSlots;
  readonly minGoalieGames: number;
}

/** What the board is narrowed to on screen, after the ranking. */
export interface BoardFilters {
  readonly position: PositionFilter;
  readonly team: string;
  readonly term: string;
  readonly picked: readonly number[];
  readonly players: Map<number, Player>;
}

/**
 * The Who's Hot leaderboard's arithmetic: which players qualify, how they are scaled, ranked,
 * sorted and narrowed, and how each cell reads. Framework-free, so Angular's
 * `HotPlayersTableComponent` and React's `HotPlayersTable` rank the board through the same code;
 * each method's comment is the one the Angular component carried.
 */
export class HotPlayersRanking {
  constructor(
    private readonly projectionCalculation: ProjectionCalculation,
    private readonly positionFilter: PositionFilterRules,
    private readonly statInfo: StatInfo,
  ) {}

  /**
   * Players with enough appearances to be worth ranking. Anyone below the threshold is dropped
   * before the z-score pool is built, so a single-game call-up can't skew the baselines the
   * rest of the league is measured against.
   *
   * The threshold only applies in per-game mode, which is where a tiny sample does damage: a
   * rate off two games looks like a superstar. Totals already discount a player who barely
   * played, so filtering them out there would only hide rows nobody was going to be misled by —
   * and the input that sets the number is hidden with the mode, so an unapplied minimum is never
   * left on screen looking as though it were in force.
   */
  qualifying(
    hotPlayers: readonly HotPlayer[],
    perGame: boolean,
    minGames: number,
  ): readonly HotPlayer[] {
    if (!perGame) {
      return hotPlayers;
    }
    return hotPlayers.filter((hot) => hot.games >= minGames);
  }

  /**
   * In per-game mode the counting stats are divided by the games the player actually dressed
   * for. Rates are left alone: a shooting percentage is already a ratio, and dividing it by
   * games would be meaningless.
   */
  scaledProjections(players: readonly HotPlayer[], perGame: boolean): Projection[] {
    if (!perGame) {
      return players.map((hot) => hot.projection);
    }
    return players.map((hot) => {
      const games = hot.games;
      if (games <= 0) {
        return hot.projection;
      }
      const keys =
        hot.projection.type === 'skater' ? SKATER_SCORING_STAT_KEYS : GOALIE_SCORING_STAT_KEYS;
      const scoring = { ...(hot.projection.stats.scoring as Record<string, number>) };
      for (const key of keys) {
        if (!this.statInfo.isRateStat(key)) {
          scoring[key] = scoring[key] / games;
        }
      }
      return {
        ...hot.projection,
        stats: { ...hot.projection.stats, scoring },
      } as Projection;
    });
  }

  rank(
    players: readonly HotPlayer[],
    projections: Projection[],
    league: LeagueRanking,
  ): RankedPlayer[] {
    const statWeights = league.statWeights;
    const activeScoringColumns = league.activeColumns.scoring;

    const fantasyPoints = projections.map((projection) =>
      projection.type === 'skater'
        ? this.projectionCalculation.computeSkaterTotalPoints(
            projection.stats.scoring,
            statWeights,
            activeScoringColumns,
          )
        : this.projectionCalculation.computeGoalieTotalPoints(
            projection.stats.scoring,
            statWeights,
            activeScoringColumns,
          ),
    );

    const roster = league.rosterSlots;
    const skaterPoolSize = league.leagueSize * skaterSlotCount(roster);
    const goaliePoolSize = league.leagueSize * roster.g;
    const zScores = this.projectionCalculation.computeZScores(
      projections,
      activeScoringColumns,
      skaterPoolSize,
      goaliePoolSize,
    );

    const isCategory = league.scoringType === 'category';
    const goalieMinimum = league.minGoalieGames;

    return projections.map((projection, index) => ({
      projection,
      hot: players[index],
      score: { fantasyPoints: fantasyPoints[index], zScore: zScores[index] },
      qualified:
        !isCategory || projection.type !== 'goalie' || players[index].games >= goalieMinimum,
    }));
  }

  sort(
    ranked: readonly RankedPlayer[],
    column: SortColumn,
    direction: SortDirection,
    scoringType: ScoringType,
  ): RankedPlayer[] {
    const sign = direction === 'asc' ? 1 : -1;
    const tieBreak = (a: RankedPlayer, b: RankedPlayer): number =>
      this.summaryValue(b, scoringType) - this.summaryValue(a, scoringType);

    if (column === 'name') {
      return [...ranked].sort((a, b) => {
        const primary = sign * a.hot.name.localeCompare(b.hot.name);
        return primary !== 0 ? primary : tieBreak(a, b);
      });
    }

    const valueOf = this.sortValueResolver(column, scoringType);
    const demoteUnqualified = column === 'summary';
    return [...ranked].sort((a, b) => {
      if (demoteUnqualified && a.qualified !== b.qualified) {
        return a.qualified ? -1 : 1;
      }
      const primary = compareStatValues(valueOf(a), valueOf(b), sign);
      return primary !== 0 ? primary : tieBreak(a, b);
    });
  }

  /**
   * The board less the league's rostered players, where it is narrowed to them. The search box
   * offers from this too: ticking a player the board then cannot show would read as broken.
   */
  available(
    sorted: readonly RankedPlayer[],
    rostered: ReadonlySet<number> | null,
  ): readonly RankedPlayer[] {
    return rostered ? sorted.filter((ranked) => !rostered.has(ranked.projection.playerId)) : sorted;
  }

  filter(sorted: readonly RankedPlayer[], filters: BoardFilters): RankedPlayer[] {
    const { position, team, term, players } = filters;
    const picked = new Set(filters.picked);
    return sorted.filter((ranked) => {
      if (!this.positionFilter.matches(ranked.projection, players, position)) {
        return false;
      }
      if (team !== 'ALL' && ranked.hot.teamAbbrev !== team) {
        return false;
      }
      return matchesPlayerFilter(ranked.projection.playerId, ranked.hot.name, term, picked);
    });
  }

  /** The clubs on the board, for the team filter to offer. */
  availableTeams(hotPlayers: readonly HotPlayer[]): string[] {
    const teams = new Set<string>();
    for (const hot of hotPlayers) {
      if (hot.teamAbbrev) {
        teams.add(hot.teamAbbrev);
      }
    }
    return [...teams].sort((a, b) => a.localeCompare(b));
  }

  /** Everyone on the leaderboard, which is who the search box offers to tick. */
  pickable(available: readonly RankedPlayer[]): PickablePlayer[] {
    return available.map((ranked) => ({
      id: ranked.projection.playerId,
      name: ranked.hot.name,
      teamAbbrev: ranked.hot.teamAbbrev,
    }));
  }

  /** The positions drawn as chips; none for a skater the pool does not hold. */
  positions(ranked: RankedPlayer, player: Player | undefined): readonly string[] {
    if (ranked.projection.type === 'goalie') {
      return ['G'];
    }
    return player?.type === 'skater' ? [...player.positions] : [];
  }

  /** Display only — `isApplicable` is what decides whether a dash is shown instead of this. */
  statValue(ranked: RankedPlayer, key: StatKey): number {
    return statValueOf(ranked.projection, key) ?? 0;
  }

  isToi(key: StatKey): boolean {
    return this.statInfo.isToiStat(key);
  }

  /**
   * A stat the player cannot have shows a dash rather than a zero. The split fills every key
   * for every player because the ranking engine works on complete lines, so without this a
   * skater's save percentage and a forward's defencemen points read as measured zeroes.
   *
   * A rate over no games is not one either: a goalie yet to play in the range has no save
   * percentage, and 0.000 would read as the worst in the league. `statValueOf` already leaves
   * it out of the sort for that reason, so the cell follows it.
   */
  isApplicable(ranked: RankedPlayer, key: StatKey, player: Player | undefined): boolean {
    if (statValueOf(ranked.projection, key) === null) {
      return false;
    }
    // Without the player we don't know their positions, and showing the number beats hiding
    // a defenceman's points behind a dash.
    return !player || this.statInfo.isStatApplicable(key, player);
  }

  /**
   * Per-game counting stats need decimals to say anything — a rounded 0 goals per game is
   * indistinguishable from a rounded 0.4, which is a 33-goal pace. Games played is the divisor
   * rather than a divided stat, so it stays the whole number it always is.
   *
   * The minimum matches the maximum so a column set to N decimals shows N of them: a whole
   * number under a 3-decimal setting reads `272.000`, not `272`.
   */
  decimalsFor(
    key: StatKey,
    decimalSettings: Record<DecimalStatKey, number>,
    perGame: boolean,
  ): string {
    const configured = decimalSettings[key as DecimalStatKey] ?? 0;
    const isDividedByGames = key !== 'gp' && !this.statInfo.isRateStat(key) && !this.isToi(key);
    const decimals = perGame && isDividedByGames ? Math.max(configured, 2) : configured;
    return `1.${decimals}-${decimals}`;
  }

  summaryValue(ranked: RankedPlayer, scoringType: ScoringType): number {
    return scoringType === 'category' ? ranked.score.zScore : ranked.score.fantasyPoints;
  }

  private sortValueResolver(
    column: Exclude<SortColumn, 'name'>,
    scoringType: ScoringType,
  ): (ranked: RankedPlayer) => number | null {
    if (column === 'summary') {
      return (ranked) => this.summaryValue(ranked, scoringType);
    }
    return (ranked) => statValueOf(ranked.projection, column);
  }
}
