import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  OnInit,
  output,
  Signal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { PlayerInjury } from '../../api/models/player-injury';
import { Player } from '../../models/player.model';
import { PositionOverrides } from '../../models/position-override';
import { SkaterPosition } from '../../models/position.model';
import { PlayerService } from '../../services/player.service';
import {
  ActiveColumns,
  PositionFilter,
  Projection,
  ScoredProjection,
  ScoringType,
  SortColumn,
  SortDirection,
} from '../../models/projection.model';
import { defaultSortDirection } from '../../models/sorting';
import {
  ManualRanking,
  orderWithPlayerAt,
  PROJECTED_RANKING,
  RankedPlayerType,
  withOrder,
} from '../../models/manual-ranking';
import { ProjectionCalculationService } from '../../services/projection-calculation.service';
import { ProjectionUpdateService } from '../../services/projection-update.service';
import { ToiService } from '../../services/toi.service';
import { PositionFilterService } from '../../services/position-filter.service';
import { ActiveColumnsService } from '../../services/active-columns.service';
import {
  DecimalStatKey,
  DEFAULT_DECIMAL_SETTINGS,
  ScaleConfig,
} from '../projection-settings-section/model';
import { readableDecimalSettings } from '../projection-settings-section/model-decimals';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
} from '../projection-defaults';
import { RosterSlots } from '../../api/models/roster-slots';
import { ProjectionsTableHeaderComponent } from './projections-table-header/projections-table-header';
import { PlayerRowComponent } from './player-row/player-row';
import { PositionFilterComponent } from './position-filter/position-filter';
import { TeamFilterComponent } from './team-filter/team-filter';
import { ScoringStatKey, StatKey, UtilityStatKey } from '../../models/stat-key.model';
import { StatInfoService } from '../../services/stat-info.service';
import { PositionTiers, TierBadge, TierPosition, TierService } from '../../services/tier.service';
import { PopoverTriggerDirective } from '../../shared/popover/popover-trigger.directive';
import { parseDecimalInput } from '../../shared/decimal-input';
import { ownLine, squaredWithPool } from '../../shared/pool-line';
import { hasHeadshots } from '../../shared/player-headshot/player-headshot';
import { shortNames } from '../../shared/short-name';
import { PinnedTableHeaderDirective } from '../../shared/pinned-table-header/pinned-table-header.directive';
import { TableScrollDirective } from '../../shared/table-scroll/table-scroll.directive';
import { LeagueSettingsMenuComponent } from './league-settings-menu/league-settings-menu';
import { ColumnsMenuComponent } from './columns-menu/columns-menu';
import { DecimalsMenuComponent } from './decimals-menu/decimals-menu';
import { RankingMenuComponent } from './ranking-menu/ranking-menu';
import { environment } from '../../../environments/environment';
import { TooltipDirective } from '../../shared/tooltip/tooltip.directive';
import { PickablePlayer, PlayerPickerComponent } from '../../shared/player-picker/player-picker';
import {
  PLAYERS_PER_PAGE,
  ProjectionsTableRows,
  TableFilters,
  toggledSet,
} from './projections-table-rows';
import { IconComponent } from '../../shared/icon/icon';
import { LoadingIndicatorComponent } from '../../shared/loading-indicator/loading-indicator';

/** How long a queued column change waits for a frame that may never come — see queueColumnToggle. */
const COLUMN_APPLY_TIMEOUT_MS = 250;

/** Everything one undo step restores: the projected stats and which columns were on screen. */
interface TableSnapshot {
  playerProjections: Projection[];
  activeScoringColumns: Set<ScoringStatKey>;
  activeUtilityColumns: Set<UtilityStatKey>;
}

@Component({
  selector: 'app-player-projections-table',
  imports: [
    ProjectionsTableHeaderComponent,
    PlayerRowComponent,
    PositionFilterComponent,
    TeamFilterComponent,
    PlayerPickerComponent,
    PopoverTriggerDirective,
    PinnedTableHeaderDirective,
    TableScrollDirective,
    LeagueSettingsMenuComponent,
    ColumnsMenuComponent,
    DecimalsMenuComponent,
    RankingMenuComponent,
    TooltipDirective,
    IconComponent,
    LoadingIndicatorComponent,
  ],
  templateUrl: './player-projections-table.html',
  styleUrl: './player-projections-table.css',
  host: {
    '(document:keydown)': 'onHistoryKeydown($event)',
  },
})
export class PlayerProjectionsTableComponent implements OnInit {
  // The settings that used to sit in a separate panel are two-way here, so the projection page
  // can hand ownership to the table without giving up the state it autosaves.
  readonly scoringType = model.required<ScoringType>();
  readonly statWeights = model.required<Record<ScoringStatKey, number>>();
  readonly players = input.required<Player[]>();
  readonly initialProjections = input<Projection[] | null>(null);
  readonly leagueSize = model<number>(DEFAULT_LEAGUE_SIZE);
  readonly rosterSlots = model<RosterSlots>(DEFAULT_ROSTER_SLOTS);
  readonly minGoalieGames = model<number>(DEFAULT_MIN_GOALIE_GAMES);
  readonly saveStatus = input<'idle' | 'saving' | 'saved' | 'error'>('idle');
  /**
   * A hard cap on how many rows are ever rendered, for surfaces that show a taste of the list
   * rather than the list. When set, paging is off entirely: `Show more` never appears, because
   * on the landing demo the rest of the list is what an account is for.
   */
  readonly maxVisiblePlayers = input<number | null>(null);
  readonly showFullSeasonButton = input<boolean>(false);
  readonly fullSeasonRequested = output<void>();

  /** Turns on the column menus, the add-column cell and the league toolbar. */
  readonly columnControls = input<boolean>(false);

  /**
   * Renders the table as something to read rather than to edit: the stat cells print their
   * numbers, the weight row shows what the totals were scored with without offering to change it,
   * the ranks are not typed into, and the document controls (undo, redo, save status) go with
   * them, since nothing here can change any more. The editor sets it for a followed projection,
   * which is a mirror of somebody else's and is rewritten whenever they share it again.
   *
   * <p>It does not imply `columnControls`: which columns are shown is the surface's own call.
   */
  readonly readOnly = input<boolean>(false);
  /** Whether the league settings are unfolded on a phone; the toggle exists at no other width. */
  readonly settingsOpen = signal(false);
  /** Whether the Stats menu is showing the decimals under the stat picker. */
  readonly decimalsOpen = signal(false);

  /**
   * Turns on correcting a player's positions. Separate from `columnControls` because it needs
   * somewhere to save to: the landing demo has the toolbar but no projection behind it.
   */
  readonly positionControls = input<boolean>(false);
  /** The corrections already made, so a row can show it carries one and the toolbar can count. */
  readonly positionOverrides = input<PositionOverrides>(new Map());

  /**
   * The players whose rows the server added to this projection that the owner has not
   * acknowledged, or null when there are none. They come as a filter rather than a marker: the
   * rows look like every other row, and forty of them in a table of sixteen hundred cannot be
   * found by eye.
   */
  readonly newPlayerIds = input<ReadonlySet<number> | null>(null);
  readonly positionsChanged = output<{ playerId: number; positions: SkaterPosition[] | null }>();
  readonly positionsReset = output<void>();

  readonly overriddenPositionCount = computed(() => this.positionOverrides().size);
  /**
   * The league these settings were imported from, once there is one. Connecting a league is a
   * call to action while it hasn't happened; afterwards it is provenance, so it moves off the
   * toolbar and into the league menu rather than holding a button of its own forever.
   */
  readonly syncedLeagueName = input<string | null>(null);

  /**
   * The League setup menu holds the category ranking inputs and, once a league has been imported,
   * where it came from. A points league that has imported nothing leaves it empty — its scoring is
   * the weight row in the table header — so the button is not offered at all.
   */
  readonly hasLeagueSetup = computed(
    () => this.scoringType() === 'category' || !!this.syncedLeagueName(),
  );
  readonly manageSyncRequested = output<void>();

  /**
   * Whether each half of the pool is ordered by its projections or by the owner. Two-way, since
   * the order is edited in the rows and the choice in the menu, and the page above autosaves both.
   */
  readonly rankingControls = input<boolean>(false);
  readonly manualRanking = model<ManualRanking>(PROJECTED_RANKING);

  /** The build switch, so the whole control is absent until the feature is turned on. */
  protected readonly rankingEnabled = environment.manualRankingEnabled;

  /**
   * Which stats the projection scores, and which utility columns sit beside them. These two are
   * the table's only account of its columns — it used to take an `activeColumns` input carrying
   * the same two sets, and a surface that bound one and not the other got a table that rendered
   * columns its own menus could not change.
   */
  readonly activeScoringColumns = model<Set<ScoringStatKey>>(new Set<ScoringStatKey>());
  readonly activeUtilityColumns = model<Set<UtilityStatKey>>(new Set<UtilityStatKey>());

  // What the column menus draw. Ticking a stat re-scores the whole player pool and rebuilds every
  // row underneath, which is a few hundred milliseconds of work that Angular would otherwise do
  // before the browser gets to paint the tick — so the checkbox sits still under the cursor and
  // the click reads as ignored. These run ahead of the real columns instead: the menu redraws from
  // them at once and the table catches up on the next frame. They are linked signals, so anything
  // that changes the columns from elsewhere — an undo, a league sync, opening another projection —
  // resets them without either side having to know about it.
  readonly shownScoringColumns = linkedSignal(() => this.activeScoringColumns());
  readonly shownUtilityColumns = linkedSignal(() => this.activeUtilityColumns());
  private queuedColumnToggles: (() => void)[] = [];
  private pendingFlushTimers: ReturnType<typeof setTimeout>[] = [];

  readonly filteredActiveColumns = computed<ActiveColumns>(() =>
    this.activeColumnsService.filterAndSortActiveColumns(
      { scoring: this.activeScoringColumns(), utility: this.activeUtilityColumns() },
      this.columnFilter(),
    ),
  );
  readonly scaleSettings = model.required<Record<UtilityStatKey, ScaleConfig>>();
  readonly decimalSettings = model<Record<DecimalStatKey, number>>(DEFAULT_DECIMAL_SETTINGS);
  readonly useDefaultDecimals = model.required<boolean>();

  /**
   * What the table is actually written and scored with. Identical to the settings above unless
   * the board holds fractions the defaults would round away — the AI projection's lines do, and
   * printing 49.4 goals as 49 threw away both the number and the point of it. See
   * {@link readableDecimalSettings}.
   */
  readonly readableDecimals = computed(() =>
    readableDecimalSettings(
      this.playerProjections(),
      this.decimalSettings(),
      this.useDefaultDecimals(),
    ),
  );

  /**
   * A column's decimals set by hand. The menu edits what is on screen, so the settings it hands
   * back already hold every decimal place the defaults were showing; the flag goes off with them,
   * or the defaults would put the fractional column's decimal place straight back.
   */
  onDecimalSettingsChange(settings: Record<DecimalStatKey, number>): void {
    this.decimalSettings.set(settings);
    this.useDefaultDecimals.set(false);
  }

  /**
   * The way back from {@link onDecimalSettingsChange}. One column set by hand switches the
   * defaults off for every column, fractional ones included, so without this a single edit
   * could not be taken back.
   */
  resetDecimals(): void {
    this.decimalSettings.set(DEFAULT_DECIMAL_SETTINGS);
    this.useDefaultDecimals.set(true);
  }

  readonly sortColumn = signal<SortColumn>('summary');
  readonly sortDirection = signal<SortDirection>('desc');

  readonly playerProjections = signal<Projection[]>([]);

  // Undo/redo history for stat edits and column changes. Snapshots are pushed onto `undoStack`
  // before each mutation; consecutive edits to the same cell (same `lastEditSignature`) coalesce
  // into a single step so typing "25" is one undo, not two. Since `ProjectionUpdateService` only
  // clones the changed player, each snapshot is a cheap array of mostly-shared references.
  //
  // Columns belong in the same history as the stat edits: removing one is a single click in a
  // menu, and it is only a cheap click if Ctrl+Z brings it straight back.
  private static readonly MAX_HISTORY = 50;
  private readonly undoStack = signal<TableSnapshot[]>([]);
  private readonly redoStack = signal<TableSnapshot[]>([]);
  private lastEditSignature: string | null = null;
  private fullSeasonEditCounter = 0;
  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);

  private readonly realTimeSortedProjections = computed((): ScoredProjection[] =>
    this.rows.sorted(
      this.scoredProjections(),
      this.sortColumn(),
      this.sortDirection(),
      this.scoringType(),
      this.playerMap(),
    ),
  );

  onSort(column: SortColumn): void {
    if (this.sortColumn() === column) {
      this.sortDirection.update((direction) => (direction === 'desc' ? 'asc' : 'desc'));
    } else {
      this.sortColumn.set(column);
      this.sortDirection.set(defaultSortDirection(column));
    }
  }
  readonly filteredAndSortedProjections: Signal<ScoredProjection[]> = computed(() =>
    this.rows.filtered(
      this.realTimeSortedProjections(),
      this.playerMap(),
      this.filters(),
      this.players(),
    ),
  );
  filteredAndSortedPlayerProjectionsExcludingCurrentPlayerEdit: Signal<ScoredProjection[]> =
    computed(() => {
      if (!this.editingPlayerId()) {
        return this.filteredAndSortedProjections();
      }
      return this.rows.inLockedOrder(
        this.scoredProjections(),
        this.lockedOrder(),
        this.playerMap(),
        this.filters(),
        this.players(),
      );
    });

  /** What the toolbar's filters narrow the rows to. */
  private readonly filters = computed<TableFilters>(() => ({
    position: this.positionFilter(),
    team: this.teamFilter(),
    rookieIds: this.rookieIds(),
    rookiesOnly: this.rookiesOnly(),
    newPlayerIds: this.newPlayerIds(),
    newPlayersOnly: this.newPlayersOnly(),
  }));

  private readonly projectionCalculationService = inject(ProjectionCalculationService);
  private readonly projectionUpdateService = inject(ProjectionUpdateService);
  private readonly toiService = inject(ToiService);
  private readonly playerService = inject(PlayerService);
  private readonly positionFilterService = inject(PositionFilterService);
  private readonly activeColumnsService = inject(ActiveColumnsService);
  private readonly statInfoService = inject(StatInfoService);
  private readonly tierService = inject(TierService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly rows = new ProjectionsTableRows(
    this.projectionCalculationService,
    this.positionFilterService,
    this.tierService,
  );

  /** The rows as they are scored; see `ProjectionsTableRows.roundedProjections`. */
  private readonly roundedProjections = computed((): Projection[] =>
    this.rows.roundedProjections(this.playerProjections(), this.readableDecimals()),
  );

  readonly scoredProjections = computed((): ScoredProjection[] =>
    this.rows.scoredProjections(this.playerProjections(), this.roundedProjections(), {
      statWeights: this.statWeights(),
      activeScoringColumns: this.activeScoringColumns(),
      scoringType: this.scoringType(),
      leagueSize: this.leagueSize(),
      rosterSlots: this.rosterSlots(),
      minGoalieGames: this.minGoalieGames(),
      manualRanking: this.manualRanking(),
    }),
  );

  private readonly positionFilterState = signal<PositionFilter>('ALL');
  readonly positionFilter: Signal<PositionFilter> = this.positionFilterState.asReadonly();

  /**
   * Narrowing to a position can take the sorted column off the screen with it: a board of left
   * wings has no goalie columns to sort by. Rather than leave the rows in an order nothing on
   * screen explains, the sort falls back to the ranking.
   */
  setPositionFilter(filter: PositionFilter): void {
    this.positionFilterState.set(filter);
    if (
      this.activeColumnsService.showsSortColumn(
        this.sortColumn(),
        { scoring: this.activeScoringColumns(), utility: this.activeUtilityColumns() },
        filter,
      )
    ) {
      return;
    }
    this.sortColumn.set('summary');
    this.sortDirection.set(defaultSortDirection('summary'));
  }

  /**
   * Ids of this season's rookies, or null while unknown — either still loading or the server
   * declining to say, which it does in any environment without the projection service. Both
   * read the same way here: no marker and no filter, rather than every player a veteran.
   */
  private readonly rookieResource = rxResource({
    stream: () => this.playerService.getRookieIds(),
    defaultValue: null as Set<number> | null,
  });

  // hasValue() rather than value(): a resource in an error state throws when read, and this is
  // a decoration on the table — a rookies request that fails must leave the table standing.
  readonly rookieIds = computed(() =>
    this.rookieResource.hasValue() ? this.rookieResource.value() : null,
  );
  readonly rookiesOnly = signal(false);

  /** Only offer the filter when there is something to filter to. */
  readonly rookiesAvailable = computed(() =>
    this.rows.rookiesAvailable(this.rookieIds(), this.players()),
  );

  isRookie(playerId: number): boolean {
    return this.rookieIds()?.has(playerId) ?? false;
  }

  /**
   * The current injury report, or null while unknown — still loading, or a server without
   * the projection service, which reads the same way here: no marker rather than a fit league.
   */
  private readonly injuryResource = rxResource({
    stream: () => this.playerService.getInjuries(),
    defaultValue: null as Map<number, PlayerInjury> | null,
  });

  readonly injuries = computed(() =>
    this.injuryResource.hasValue() ? this.injuryResource.value() : null,
  );

  injuryFor(playerId: number): PlayerInjury | null {
    return this.injuries()?.get(playerId) ?? null;
  }

  /** Set from the page's "Player list updated" notice, which carries the checkbox. */
  readonly newPlayersOnly = model(false);

  /** Only narrow when there is someone to narrow to. */
  readonly newPlayersAvailable = computed(() =>
    this.rows.newPlayersAvailable(this.newPlayerIds(), this.players()),
  );

  readonly teamFilter = signal<string>('ALL');
  readonly availableTeams = computed<string[]>(() => this.rows.availableTeams(this.players()));

  readonly searchTerm = signal('');
  /** The players ticked in the search box's list, which the table then shows alone. */
  readonly pickedPlayerIds = signal<readonly number[]>([]);

  /** Everyone the table can draw, which is who the search box offers to tick. */
  readonly pickablePlayers = computed<PickablePlayer[]>(() => {
    const players = this.playerMap();
    return this.scoredProjections()
      .map((sp) => players.get(sp.projection.playerId))
      .filter((player): player is Player => !!player);
  });

  readonly searchedProjections = computed<ScoredProjection[]>(() =>
    this.rows.searched(
      this.filteredAndSortedPlayerProjectionsExcludingCurrentPlayerEdit(),
      this.searchTerm(),
      this.pickedPlayerIds(),
      this.playerMap(),
    ),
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
    const columns = untracked(() => ({
      scoring: this.activeScoringColumns(),
      utility: this.activeUtilityColumns(),
    }));
    if (
      untracked(() => this.activeColumnsService.showsSortColumn(this.sortColumn(), columns, filter))
    ) {
      return;
    }
    this.sortColumn.set('summary');
    this.sortDirection.set(defaultSortDirection('summary'));
  });

  readonly matchingCount = computed(() => this.searchedProjections().length);

  readonly visibleCount = linkedSignal({
    source: () => ({
      term: this.searchTerm(),
      picked: this.pickedPlayerIds(),
      position: this.positionFilter(),
      team: this.teamFilter(),
      rookiesOnly: this.rookiesOnly(),
      newPlayersOnly: this.newPlayersOnly(),
      sortColumn: this.sortColumn(),
      sortDirection: this.sortDirection(),
    }),
    computation: () => this.maxVisiblePlayers() ?? PLAYERS_PER_PAGE,
  });

  readonly visibleProjections = computed<ScoredProjection[]>(() =>
    this.searchedProjections().slice(0, this.visibleCount()),
  );

  readonly hasMore = computed(
    () => this.maxVisiblePlayers() === null && this.visibleCount() < this.matchingCount(),
  );

  editingPlayerId = signal<number | null>(null);
  private readonly lockedOrder = signal<number[]>([]);

  ngOnInit(): void {
    this.initializeProjection();
    // A queued column change belongs to a table that is still on screen; leaving the timer to fire
    // into a destroyed component would push a column onto a parent that has already moved on.
    this.destroyRef.onDestroy(() => {
      this.queuedColumnToggles = [];
      this.pendingFlushTimers.forEach((timer) => clearTimeout(timer));
      this.pendingFlushTimers = [];
    });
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
  overallRanks: Signal<Map<number, number>> = computed(() =>
    this.rows.overallRanks(this.scoredProjections(), this.playerMap(), this.scoringType()),
  );

  /**
   * Whether the # column carries two numbers: the row's place on screen, and the ranking in
   * brackets. It does whenever the table is not the whole pool in ranking order — narrowed by any
   * filter (the position, the team, the rookies) or sorted by another column, since sorted by
   * penalty minutes the "1" is the most penalised player, not the best. In ranking order over the
   * whole pool the two are the same number, and the single one is the ranking already.
   *
   * <p>Narrowing is measured against the ranking rather than asking each filter in turn, so a
   * filter added later is covered by having narrowed the table, without anything here being told
   * about it.
   */
  readonly showsOverallRank = computed(
    () =>
      this.sortColumn() !== 'summary' ||
      this.sortDirection() !== 'desc' ||
      this.filteredAndSortedProjections().length < this.overallRanks().size,
  );

  positionRanks: Signal<Map<number, number>> = computed(() =>
    this.rows.positionRanks(this.filteredAndSortedProjections()),
  );

  /**
   * The player type whose own places the # column is currently showing, if any: the rows are that
   * whole type, it is hand ranked, and they are in ranking order. Only then is the number beside a
   * player the number someone would type to move him, so only then is the column an input.
   *
   * Measured off the rows rather than by asking each filter, so a filter added later is covered by
   * having narrowed the table, the same way {@link showsOverallRank} is.
   */
  readonly rankableType = computed<RankedPlayerType | null>(() => {
    if (!this.rankingEnabled || !this.rankingControls()) {
      return null;
    }
    return this.rows.rankableType(
      this.filteredAndSortedProjections(),
      this.scoredProjections(),
      this.sortColumn(),
      this.sortDirection(),
      this.manualRanking(),
    );
  });

  /** Puts a player at a place among his own type, from the # column. */
  setRank(playerId: number, rank: number): void {
    const type = this.rankableType();
    if (!type) {
      return;
    }
    const order = orderWithPlayerAt(
      this.filteredAndSortedProjections().map((sp) => sp.projection.playerId),
      playerId,
      rank,
    );
    this.manualRanking.update((ranking) => withOrder(ranking, type, order));
  }

  /**
   * The view a type is ranked in: that type alone, in ranking order, with nothing else narrowing
   * it. Taking the owner there beats explaining where it is, and switching a type to their own
   * order is a statement that they mean to start ordering it.
   */
  showForRanking(type: RankedPlayerType): void {
    this.searchTerm.set('');
    this.pickedPlayerIds.set([]);
    this.teamFilter.set('ALL');
    this.rookiesOnly.set(false);
    this.newPlayersOnly.set(false);
    this.setPositionFilter(type === 'goalie' ? 'G' : 'SKATER');
    this.sortColumn.set('summary');
    this.sortDirection.set(defaultSortDirection('summary'));
  }

  private readonly playerMap = computed(() => new Map(this.players().map((p) => [p.id, p])));

  /** Tier lists per position; see `ProjectionsTableRows.tiers`. */
  private readonly tiers = computed<Map<TierPosition, PositionTiers>>(() =>
    this.rows.tiers(
      {
        scored: this.scoredProjections(),
        players: this.playerMap(),
        scoringType: this.scoringType(),
        leagueSize: this.leagueSize(),
        rosterSlots: this.rosterSlots(),
      },
      environment.tiersEnabled,
    ),
  );

  /** A tier chip per visible player, for the filtered position or else his strongest one. */
  readonly tierBadges = computed<Map<number, TierBadge>>(() =>
    this.rows.tierBadges(this.tiers(), this.positionFilter(), this.visibleProjections()),
  );

  /** Which visible rows open a new tier; see `ProjectionsTableRows.tierDividers`. */
  readonly tierDividers = computed<Map<number, number>>(() =>
    this.rows.tierDividers(
      this.tiers(),
      {
        positionFilter: this.positionFilter(),
        sortColumn: this.sortColumn(),
        sortDirection: this.sortDirection(),
        team: this.teamFilter(),
        term: this.searchTerm(),
        pickedPlayerIds: this.pickedPlayerIds(),
      },
      this.visibleProjections(),
    ),
  );

  /** Rank, name, the active stat columns and the summary — what a divider row has to span. */
  readonly columnCount = computed(
    () => 3 + this.filteredActiveColumns().utility.size + this.filteredActiveColumns().scoring.size,
  );

  /** Whether the rows draw headshots at all: not while no player in the pool has a picture. */
  readonly showHeadshots = computed(() => hasHeadshots(this.players()));

  /** The phone's short form of each name in the pool, left out wherever two would collide. */
  private readonly shortNames = computed(() => shortNames(this.players().map((p) => p.name)));

  shortNameFor(playerId: number): string | null {
    return this.shortNames().get(this.getPlayer(playerId).name) ?? null;
  }

  getPlayer(playerId: number): Player {
    return this.playerMap().get(playerId)!;
  }

  showMore(): void {
    this.visibleCount.update((count) => count + PLAYERS_PER_PAGE);
  }

  private initializeProjection(): void {
    const initial = this.initialProjections();
    if (initial) {
      const players = this.playerMap();
      // An empty pool is not "every one of these players left the league", it is "we do not know
      // the league". Filtering against it would discard the whole projection, and the editor is
      // not supposed to render at all in that state (see draft-projection's error state) — this
      // guard is what makes the table safe on its own if it ever does.
      if (players.size === 0) {
        this.playerProjections.set(initial);
        return;
      }
      this.playerProjections.set(
        initial
          .filter((projection) => players.has(projection.playerId))
          .map((projection) => squaredWithPool(projection, players.get(projection.playerId))),
      );
      return;
    }

    this.playerProjections.set(this.players().map((player) => ownLine(player)));
  }

  private roundStat(value: number, key: DecimalStatKey): number {
    return this.rows.roundStat(value, key, this.readableDecimals());
  }

  onRowFocusIn(playerId: number): void {
    if (this.editingPlayerId() === playerId) return;
    this.lockedOrder.set(this.realTimeSortedProjections().map((sp) => sp.projection.playerId));
    this.editingPlayerId.set(playerId);
  }

  onRowFocusOut(event: FocusEvent): void {
    const relatedTarget = event.relatedTarget as HTMLElement | null;
    const currentTarget = event.currentTarget as HTMLElement;
    if (relatedTarget && currentTarget.contains(relatedTarget)) return;
    this.editingPlayerId.set(null);
    // Leaving the row ends the current edit run, so re-entering the same cell later starts a
    // fresh undo step instead of coalescing onto the previous one.
    this.lastEditSignature = null;
  }

  onToiKeydown(playerId: number, event: KeyboardEvent): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? 1 : -1;
    this.commitEdit(`${playerId}:toiPerGame`, (playerProjections) =>
      this.projectionUpdateService.applyToiDelta(
        playerProjections,
        playerId,
        delta,
        this.scaleSettings(),
      ),
    );
  }

  onStatInput(playerId: number, key: StatKey, event: Event): void {
    const raw = (event.target as HTMLInputElement).value;
    const parsed = this.statInfoService.isToiStat(key)
      ? this.toiService.parseToi(raw)
      : parseDecimalInput(raw);
    const decimals = this.readableDecimals();
    const rounded = key in decimals ? this.roundStat(parsed, key as DecimalStatKey) : parsed;
    let value = this.statInfoService.canStatBeNegative(key) ? rounded : Math.max(0, rounded);
    if (this.statInfoService.isPercentageStat(key)) {
      value = Math.min(100, value);
    }
    this.commitEdit(`${playerId}:${key}`, (playerProjections) =>
      this.projectionUpdateService.applyStatValue(
        playerProjections,
        playerId,
        key,
        value,
        this.scaleSettings(),
      ),
    );
  }

  applyFullSeasonGames(scaleStats: boolean, minGamesToScale: number, scaleGoalies = false): void {
    // A unique signature keeps each "Full season" bulk edit as its own undo step.
    this.fullSeasonEditCounter += 1;
    this.commitEdit(`full-season:${this.fullSeasonEditCounter}`, (playerProjections) =>
      this.projectionUpdateService.applyFullSeasonGames(
        playerProjections,
        this.scaleSettings(),
        scaleStats,
        minGamesToScale,
        scaleGoalies,
      ),
    );
  }

  private snapshot(): TableSnapshot {
    return {
      playerProjections: this.playerProjections(),
      activeScoringColumns: this.activeScoringColumns(),
      activeUtilityColumns: this.activeUtilityColumns(),
    };
  }

  private restore(snapshot: TableSnapshot): void {
    this.playerProjections.set(snapshot.playerProjections);
    // A step taken before a league was imported must not undo what the league set.
    if (this.syncedLeagueName() === null) {
      this.activeScoringColumns.set(snapshot.activeScoringColumns);
    }
    this.activeUtilityColumns.set(snapshot.activeUtilityColumns);
  }

  private pushHistory(signature: string): void {
    const coalesce = signature === this.lastEditSignature && this.undoStack().length > 0;
    if (!coalesce) {
      this.undoStack.update((stack) =>
        [...stack, this.snapshot()].slice(-PlayerProjectionsTableComponent.MAX_HISTORY),
      );
    }
    this.redoStack.set([]);
    this.lastEditSignature = signature;
  }

  private commitEdit(
    signature: string,
    mutate: (playerProjections: Projection[]) => Projection[],
  ): void {
    this.pushHistory(signature);
    this.playerProjections.set(mutate(this.playerProjections()));
  }

  toggleScoringColumn(statKey: ScoringStatKey): void {
    this.shownScoringColumns.update((columns) => toggledSet(columns, statKey));
    this.queueColumnToggle(() => {
      this.pushHistory(`column:scoring:${statKey}`);
      this.activeScoringColumns.update((columns) => toggledSet(columns, statKey));
    });
  }

  toggleUtilityColumn(statKey: UtilityStatKey): void {
    this.shownUtilityColumns.update((columns) => toggledSet(columns, statKey));
    this.queueColumnToggle(() => {
      this.pushHistory(`column:utility:${statKey}`);
      this.activeUtilityColumns.update((columns) => toggledSet(columns, statKey));
    });
  }

  /**
   * Holds a column change until the tick the user just made has been painted. A frame callback
   * still runs before that paint, so the work is handed to a task scheduled from inside one —
   * the browser can only reach it once the frame is on screen. The timer alongside it is there
   * because a backgrounded tab stops producing frames altogether, and a change nobody can see
   * still has to land rather than sit in the queue until the tab is looked at again.
   *
   * Ticking several stats in a row queues them all and rescoring happens once, which is both
   * faster and what the menu is for: it deliberately stays open so more than one can be picked.
   */
  private queueColumnToggle(apply: () => void): void {
    this.queuedColumnToggles.push(apply);
    if (this.queuedColumnToggles.length > 1) {
      return;
    }
    requestAnimationFrame(() => this.scheduleFlush(0));
    this.scheduleFlush(COLUMN_APPLY_TIMEOUT_MS);
  }

  private scheduleFlush(delayMs: number): void {
    const timer = setTimeout(() => this.flushColumnToggles(), delayMs);
    this.pendingFlushTimers.push(timer);
  }

  /**
   * Applies every queued column change now. Anything that reads or rewrites the real columns —
   * undo, redo — settles them first rather than racing the frame they are waiting for. Calling it
   * with nothing queued does nothing, which is what lets the frame and the timer above both aim
   * at it without having to know which of them got there first.
   */
  flushColumnToggles(): void {
    this.pendingFlushTimers.forEach((timer) => clearTimeout(timer));
    this.pendingFlushTimers = [];
    const queued = this.queuedColumnToggles;
    this.queuedColumnToggles = [];
    queued.forEach((apply) => apply());
  }

  toggleScale(utilityKey: UtilityStatKey): void {
    this.scaleSettings.update((settings) => ({
      ...settings,
      [utilityKey]: { ...settings[utilityKey], scale: !settings[utilityKey].scale },
    }));
  }

  toggleScaleStat(utilityKey: UtilityStatKey, statKey: ScoringStatKey): void {
    this.scaleSettings.update((settings) => ({
      ...settings,
      [utilityKey]: {
        ...settings[utilityKey],
        scalableStats: toggledSet(settings[utilityKey].scalableStats, statKey),
      },
    }));
  }

  /** An imported league's type is its own; see `syncedLeagueName`. */
  selectScoringType(type: ScoringType): void {
    if (this.syncedLeagueName() === null) {
      this.scoringType.set(type);
    }
  }

  undo(): void {
    this.flushColumnToggles();
    const stack = this.undoStack();
    if (stack.length === 0) return;
    this.redoStack.update((redo) => [...redo, this.snapshot()]);
    this.restore(stack[stack.length - 1]);
    this.undoStack.set(stack.slice(0, -1));
    this.lastEditSignature = null;
  }

  redo(): void {
    this.flushColumnToggles();
    const stack = this.redoStack();
    if (stack.length === 0) return;
    this.undoStack.update((undo) => [...undo, this.snapshot()]);
    this.restore(stack[stack.length - 1]);
    this.redoStack.set(stack.slice(0, -1));
    this.lastEditSignature = null;
  }

  onHistoryKeydown(event: KeyboardEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    const key = event.key.toLowerCase();
    const isUndo = key === 'z' && !event.shiftKey;
    const isRedo = key === 'y' || (key === 'z' && event.shiftKey);
    if (!isUndo && !isRedo) return;

    // Preserve the browser's native text undo in other editable fields (rename, search).
    // Our stat cells commit each keystroke straight into projection state, so there is no
    // useful native undo to keep there — handle those ourselves.
    const target = event.target as HTMLElement | null;
    const editable = target?.closest('input, textarea, select, [contenteditable="true"]');
    if (editable && !editable.closest('app-stat-input')) return;

    event.preventDefault();
    if (isUndo) {
      this.undo();
    } else {
      this.redo();
    }
  }
}
