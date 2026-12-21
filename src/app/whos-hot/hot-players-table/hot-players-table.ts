import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  Signal,
  signal,
  untracked,
} from '@angular/core';
import { Player } from '../../models/player.model';
import {
  ActiveColumns,
  PositionFilter,
  Projection,
  ScoringType,
  SortColumn,
  SortDirection,
} from '../../models/projection.model';
import { defaultSortDirection } from '../../models/sorting';
import { ScoringStatKey, StatKey } from '../../models/stat-key.model';
import { ProjectionCalculationService } from '../../services/projection-calculation.service';
import { PositionFilterService } from '../../services/position-filter.service';
import { ActiveColumnsService } from '../../services/active-columns.service';
import { StatInfoService } from '../../services/stat-info.service';
import { HotPlayer } from '../../services/whos-hot.service';
import { RosterSlots } from '../../api/models/roster-slots';
import {
  DecimalStatKey,
  DEFAULT_DECIMAL_SETTINGS,
} from '../../draft-projection/projection-settings-section/model';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
} from '../../draft-projection/projection-defaults';
import {
  hasHeadshots,
  PlayerHeadshotComponent,
} from '../../shared/player-headshot/player-headshot';
import { PositionChipsComponent } from '../../shared/position-chips/position-chips';
import { ProjectionsTableHeaderComponent } from '../../draft-projection/player-projections-table/projections-table-header/projections-table-header';
import { PositionFilterComponent } from '../../draft-projection/player-projections-table/position-filter/position-filter';
import { TeamFilterComponent } from '../../draft-projection/player-projections-table/team-filter/team-filter';
import { TooltipDirective } from '../../shared/tooltip/tooltip.directive';
import { PickablePlayer, PlayerPickerComponent } from '../../shared/player-picker/player-picker';
import { PinnedTableHeaderDirective } from '../../shared/pinned-table-header/pinned-table-header.directive';
import { TableScrollDirective } from '../../shared/table-scroll/table-scroll.directive';
import { FormatToiPipe } from '../../pipes/format-toi.pipe';
import { DecimalPipe } from '@angular/common';
import { shortNames } from '../../shared/short-name';
import { ToggleSwitchComponent } from '../../draft-projection/projection-settings-section/toggle-switch/toggle-switch';
import { TeamLogoComponent } from '../../shared/team-logo/team-logo';
import {
  HotPlayersRanking,
  NOT_APPLICABLE,
  PLAYERS_PER_PAGE,
  RankedPlayer,
} from './hot-players-ranking';

/**
 * The Who's hot leaderboard: measured production over a game range, ranked the way the user's
 * league scores it.
 *
 * Read-only by design. These are numbers that already happened — unlike a projection there is
 * nothing here to edit, so the table shows values rather than inputs. The league is not edited
 * here either: its scoring, size and stats all come from the synced league, which the page asks
 * for before it draws this table at all.
 */
@Component({
  selector: 'app-hot-players-table',
  imports: [
    PlayerHeadshotComponent,
    PositionChipsComponent,
    ProjectionsTableHeaderComponent,
    PositionFilterComponent,
    TeamFilterComponent,
    PlayerPickerComponent,
    TooltipDirective,
    PinnedTableHeaderDirective,
    TableScrollDirective,
    FormatToiPipe,
    DecimalPipe,
    ToggleSwitchComponent,
    TeamLogoComponent,
  ],
  templateUrl: './hot-players-table.html',
  styleUrl: './hot-players-table.css',
})
export class HotPlayersTableComponent {
  private readonly activeColumnsService = inject(ActiveColumnsService);
  private readonly ranking = new HotPlayersRanking(
    inject(ProjectionCalculationService),
    inject(PositionFilterService),
    inject(StatInfoService),
  );

  readonly hotPlayers = input.required<HotPlayer[]>();
  readonly players = input.required<Player[]>();
  readonly activeColumns = input.required<ActiveColumns>();
  readonly statWeights = model.required<Record<ScoringStatKey, number>>();
  readonly decimalSettings = model<Record<DecimalStatKey, number>>(DEFAULT_DECIMAL_SETTINGS);
  readonly perGame = input<boolean>(false);
  readonly minGames = input<number>(1);
  /** Named rather than derived, so an empty leaderboard can say which season came back empty. */
  readonly seasonLabel = input.required<string>();
  /**
   * The rows are not ready: still loading, or the load failed. The page's status is shown in their
   * place rather than the page dropping this component, which holds the filters and the sort — a
   * new game range is a new fetch, and rebuilding the table for it reset every one of them.
   */
  readonly rowsPending = input(false);

  /**
   * Nothing came back for the whole season, as opposed to nothing surviving the filters. A season
   * that hasn't been played yet is on the dropdown, so this is a normal answer rather than a
   * failure, and telling the user to widen their range would be advice that cannot help.
   */
  readonly seasonNotPlayed = computed(() => this.hotPlayers().length === 0);

  // How the synced league scores, as its sync left it. Read here, never set: the league is
  // changed by syncing another one.
  readonly scoringType = input.required<ScoringType>();
  readonly leagueSize = input<number>(DEFAULT_LEAGUE_SIZE);
  readonly rosterSlots = input<RosterSlots>(DEFAULT_ROSTER_SLOTS);
  /** Games a goalie needs in the range to be ranked with the rest in a category league. */
  readonly minGoalieGames = input<number>(DEFAULT_MIN_GOALIE_GAMES);

  /** The league these settings were imported from. */
  readonly syncedLeagueName = input<string | null>(null);

  /** Whether to offer the switch below at all: the page decides, by environment and league. */
  readonly availableFilter = input(false);
  /** Only the players nobody in the synced league holds. */
  readonly availableOnly = model(false);
  /**
   * Who the synced league's teams hold, or null while the board shows everyone. Applied as a
   * filter, after the ranking: the z-scores are measured against the whole league, as they are
   * under every other filter, so a player ranks the same whether or not the rostered players
   * are shown beside him.
   */
  readonly rosteredPlayerIds = input<ReadonlySet<number> | null>(null);

  readonly sortColumn = signal<SortColumn>('summary');
  readonly sortDirection = signal<SortDirection>('desc');
  private readonly positionFilterState = signal<PositionFilter>('ALL');
  readonly positionFilter: Signal<PositionFilter> = this.positionFilterState.asReadonly();
  readonly teamFilter = signal<string>('ALL');
  readonly searchTerm = signal('');
  /** The players ticked in the search box's list, which the table then shows alone. */
  readonly pickedPlayerIds = signal<readonly number[]>([]);

  readonly filteredActiveColumns = computed<ActiveColumns>(() =>
    this.activeColumnsService.filterAndSortActiveColumns(this.activeColumns(), this.columnFilter()),
  );

  /** What the columns are narrowed by: the position filter, or failing that the kind picked. */
  readonly columnFilter = computed<PositionFilter>(() =>
    this.activeColumnsService.columnFilter(
      this.positionFilter(),
      this.pickedPlayerIds(),
      this.players(),
    ),
  );

  /**
   * The columns can leave with a pick as they can with the position filter, and take the sorted
   * column with them: the same fall back to the ranking, for the same reason.
   */
  private readonly keepSortOnScreen = effect(() => {
    const filter = this.columnFilter();
    const columns = untracked(() => this.activeColumns());
    if (
      untracked(() => this.activeColumnsService.showsSortColumn(this.sortColumn(), columns, filter))
    ) {
      return;
    }
    this.sortColumn.set('summary');
    this.sortDirection.set(defaultSortDirection('summary'));
  });

  /**
   * Narrowing to a position can take the sorted column off the screen with it: a leaderboard of
   * left wings has no goalie columns to sort by. Rather than leave the rows in an order nothing
   * on screen explains, the sort falls back to the ranking.
   */
  setPositionFilter(filter: PositionFilter): void {
    this.positionFilterState.set(filter);
    if (
      this.activeColumnsService.showsSortColumn(this.sortColumn(), this.activeColumns(), filter)
    ) {
      return;
    }
    this.sortColumn.set('summary');
    this.sortDirection.set(defaultSortDirection('summary'));
  }

  private readonly playerMap = computed(() => new Map(this.players().map((p) => [p.id, p])));

  /** Whether the name column draws headshots at all: not while no player has a picture. */
  readonly showHeadshots = computed(() => hasHeadshots(this.players()));

  /** The phone's short form of each name on the board, as the projection editor has it. */
  private readonly shortNames = computed(() => shortNames(this.hotPlayers().map((p) => p.name)));

  shortNameFor(name: string): string | null {
    return this.shortNames().get(name) ?? null;
  }

  readonly availableTeams = computed<string[]>(() =>
    this.ranking.availableTeams(this.hotPlayers()),
  );

  /** See {@link HotPlayersRanking.qualifying}. */
  private readonly qualifying = computed(() =>
    this.ranking.qualifying(this.hotPlayers(), this.perGame(), this.minGames()),
  );

  /** See {@link HotPlayersRanking.scaledProjections}. */
  private readonly scaledProjections = computed<Projection[]>(() =>
    this.ranking.scaledProjections(this.qualifying(), this.perGame()),
  );

  readonly rankedPlayers = computed<RankedPlayer[]>(() =>
    this.ranking.rank(this.qualifying(), this.scaledProjections(), {
      statWeights: this.statWeights(),
      activeColumns: this.activeColumns(),
      scoringType: this.scoringType(),
      leagueSize: this.leagueSize(),
      rosterSlots: this.rosterSlots(),
      minGoalieGames: this.minGoalieGames(),
    }),
  );

  private readonly sortedPlayers = computed<RankedPlayer[]>(() =>
    this.ranking.sort(
      this.rankedPlayers(),
      this.sortColumn(),
      this.sortDirection(),
      this.scoringType(),
    ),
  );

  /** See {@link HotPlayersRanking.available}. */
  private readonly availablePlayers = computed<readonly RankedPlayer[]>(() =>
    this.ranking.available(this.sortedPlayers(), this.rosteredPlayerIds()),
  );

  private readonly filteredPlayers = computed<RankedPlayer[]>(() =>
    this.ranking.filter(this.availablePlayers(), {
      position: this.positionFilter(),
      team: this.teamFilter(),
      term: this.searchTerm(),
      picked: this.pickedPlayerIds(),
      players: this.playerMap(),
    }),
  );

  /** A stat the player cannot have: the dash the editor, the planner and Draft Mode draw too. */
  readonly notApplicable = NOT_APPLICABLE;

  readonly matchingCount = computed(() => this.filteredPlayers().length);

  /** Everyone on the leaderboard, which is who the search box offers to tick. */
  readonly pickablePlayers = computed<PickablePlayer[]>(() =>
    this.ranking.pickable(this.availablePlayers()),
  );

  readonly visibleCount = linkedSignal({
    source: () => ({
      term: this.searchTerm(),
      picked: this.pickedPlayerIds(),
      position: this.positionFilter(),
      team: this.teamFilter(),
      sortColumn: this.sortColumn(),
      sortDirection: this.sortDirection(),
      perGame: this.perGame(),
      rostered: this.rosteredPlayerIds(),
    }),
    computation: () => PLAYERS_PER_PAGE,
  });

  readonly visiblePlayers = computed<RankedPlayer[]>(() =>
    this.filteredPlayers().slice(0, this.visibleCount()),
  );

  readonly hasMore = computed(() => this.visibleCount() < this.matchingCount());

  toggleAvailableOnly(): void {
    this.availableOnly.update((on) => !on);
  }

  onSort(column: SortColumn): void {
    if (this.sortColumn() === column) {
      this.sortDirection.update((direction) => (direction === 'desc' ? 'asc' : 'desc'));
    } else {
      this.sortColumn.set(column);
      this.sortDirection.set(defaultSortDirection(column));
    }
  }

  showMore(): void {
    this.visibleCount.update((count) => count + PLAYERS_PER_PAGE);
  }

  headshot(playerId: number): string | undefined {
    return this.playerMap().get(playerId)?.headshot;
  }

  /** See {@link HotPlayersRanking.positions}. */
  positions(ranked: RankedPlayer): readonly string[] {
    return this.ranking.positions(ranked, this.playerMap().get(ranked.projection.playerId));
  }

  /** See {@link HotPlayersRanking.statValue}. */
  statValue(ranked: RankedPlayer, key: StatKey): number {
    return this.ranking.statValue(ranked, key);
  }

  isToi(key: StatKey): boolean {
    return this.ranking.isToi(key);
  }

  /** See {@link HotPlayersRanking.isApplicable}. */
  isApplicable(ranked: RankedPlayer, key: StatKey): boolean {
    return this.ranking.isApplicable(ranked, key, this.playerMap().get(ranked.projection.playerId));
  }

  /** See {@link HotPlayersRanking.decimalsFor}. */
  decimalsFor(key: StatKey): string {
    return this.ranking.decimalsFor(key, this.decimalSettings(), this.perGame());
  }

  summaryValue(ranked: RankedPlayer): number {
    return this.ranking.summaryValue(ranked, this.scoringType());
  }
}
