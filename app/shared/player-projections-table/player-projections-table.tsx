import { useQuery } from '@tanstack/react-query';
import {
  type FocusEvent,
  memo,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useReducer,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import {
  PLAYERS_PER_PAGE,
  ProjectionsTableRows,
  type TableFilters,
  toggledSet,
} from '../../../src/app/draft-projection/player-projections-table/projections-table-rows';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
} from '../../../src/app/draft-projection/projection-defaults';
import {
  DEFAULT_DECIMAL_SETTINGS,
  type DecimalStatKey,
  type ScaleConfig,
} from '../../../src/app/draft-projection/projection-settings-section/model';
import { readableDecimalSettings } from '../../../src/app/draft-projection/projection-settings-section/model-decimals';
import { environment } from '../../../src/environments/environment';
import {
  type ManualRanking,
  orderWithPlayerAt,
  PROJECTED_RANKING,
  type RankedPlayerType,
  withOrder,
} from '../../../src/app/models/manual-ranking';
import type { Player } from '../../../src/app/models/player.model';
import type { PositionOverrides } from '../../../src/app/models/position-override';
import type {
  PositionFilter as PositionFilterValue,
  Projection,
  ScoredProjection,
  ScoringType,
  SortColumn,
  SortDirection,
} from '../../../src/app/models/projection.model';
import { defaultSortDirection } from '../../../src/app/models/sorting';
import type { ScoringStatKey, UtilityStatKey } from '../../../src/app/models/stat-key.model';
import { ActiveColumnRules } from '../../../src/app/services/active-columns';
import { PositionFilterRules } from '../../../src/app/services/position-filter';
import { ProjectionCalculation } from '../../../src/app/services/projection-calculation';
import { ProjectionUpdateRules } from '../../../src/app/services/projection-update';
import { StatInfo } from '../../../src/app/services/stat-info';
import { TierRules } from '../../../src/app/services/tier';
import { ToiRules } from '../../../src/app/services/toi';
import { parseDecimalInput } from '../../../src/app/shared/decimal-input';
import { ownLine, squaredWithPool } from '../../../src/app/shared/pool-line';
import { shortNames } from '../../../src/app/shared/short-name';
import { getInjuries, getRookieIds } from '../../projections/projection-model-api';
import { moduleClasses } from '../class-names';
import { ColumnsMenu } from '../columns-menu/columns-menu';
import { Icon } from '../icon/icon';
import { LeagueSettingsMenu } from '../league-settings-menu/league-settings-menu';
import { useLinkedState } from '../linked-state';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { usePinnedTableHeader } from '../pinned-table-header/pinned-table-header';
import { hasHeadshots } from '../player-headshot/player-headshot';
import { type PickablePlayer, PlayerPicker } from '../player-picker/player-picker';
import { PositionFilter } from '../position-filter/position-filter';
import { ProjectionsTableHeader } from '../projections-table-header/projections-table-header';
import { useTableScroll } from '../table-scroll/table-scroll';
import { TeamFilter } from '../team-filter/team-filter';
import { Popover } from '../popover/popover';
import { Tooltip } from '../tooltip/tooltip';
import { DecimalsMenu } from './decimals-menu/decimals-menu';
import { type PositionsChange, PlayerRow, type RankChange } from './player-row/player-row';
import type { StatInputEvent, ToiKeydownEvent } from './player-row/stat-input';
import styles from './player-projections-table.module.css';
import { RankingMenu } from './ranking-menu/ranking-menu';

const cx = moduleClasses(styles);

const statInfo = new StatInfo();
const toiRules = new ToiRules();
const projectionUpdate = new ProjectionUpdateRules();
const positionFilterRules = new PositionFilterRules();
const activeColumnRules = new ActiveColumnRules(positionFilterRules, statInfo);
const rows = new ProjectionsTableRows(
  new ProjectionCalculation(),
  positionFilterRules,
  new TierRules(positionFilterRules),
);

/** How long a queued column change waits for a frame that may never come — see queueColumnToggle. */
const COLUMN_APPLY_TIMEOUT_MS = 250;

const MAX_HISTORY = 50;

/** Everything one undo step restores: the projected stats and which columns were on screen. */
interface TableSnapshot {
  playerProjections: Projection[];
  activeScoringColumns: Set<ScoringStatKey>;
  activeUtilityColumns: Set<UtilityStatKey>;
}

const NO_POSITION_OVERRIDES: PositionOverrides = new Map();
const NO_SCORING_COLUMNS = new Set<ScoringStatKey>();
const NO_UTILITY_COLUMNS = new Set<UtilityStatKey>();

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** What the page above can ask of the table, as Angular's reads it through `viewChild`. */
export interface PlayerProjectionsTableHandle {
  applyFullSeasonGames(scaleStats: boolean, minGamesToScale: number, scaleGoalies?: boolean): void;
}

export interface PlayerProjectionsTableProps {
  // The settings that used to sit in a separate panel are two-way here, so the projection page
  // can hand ownership to the table without giving up the state it autosaves.
  readonly scoringType: ScoringType;
  readonly onScoringTypeChange?: (scoringType: ScoringType) => void;
  readonly statWeights: Record<ScoringStatKey, number>;
  readonly onStatWeightsChange?: (statWeights: Record<ScoringStatKey, number>) => void;
  readonly players: readonly Player[];
  readonly initialProjections?: Projection[] | null;
  readonly leagueSize?: number;
  readonly onLeagueSizeChange?: (leagueSize: number) => void;
  readonly rosterSlots?: RosterSlots;
  readonly onRosterSlotsChange?: (rosterSlots: RosterSlots) => void;
  readonly minGoalieGames?: number;
  readonly onMinGoalieGamesChange?: (minGoalieGames: number) => void;
  readonly saveStatus?: SaveStatus;
  /**
   * A hard cap on how many rows are ever rendered, for surfaces that show a taste of the list
   * rather than the list. When set, paging is off entirely: `Show more` never appears, because
   * on the landing demo the rest of the list is what an account is for.
   */
  readonly maxVisiblePlayers?: number | null;
  readonly showFullSeasonButton?: boolean;
  readonly onFullSeasonRequested?: () => void;
  /** Turns on the column menus, the add-column cell and the league toolbar. */
  readonly columnControls?: boolean;
  /**
   * Renders the table as something to read rather than to edit: the stat cells print their
   * numbers, the weight row shows what the totals were scored with without offering to change it,
   * the ranks are not typed into, and the document controls (undo, redo, save status) go with
   * them, since nothing here can change any more. The editor sets it for a followed projection,
   * which is a mirror of somebody else's and is rewritten whenever they share it again.
   *
   * It does not imply `columnControls`: which columns are shown is the surface's own call.
   */
  readonly readOnly?: boolean;
  /**
   * Turns on correcting a player's positions. Separate from `columnControls` because it needs
   * somewhere to save to: the landing demo has the toolbar but no projection behind it.
   */
  readonly positionControls?: boolean;
  /** The corrections already made, so a row can show it carries one and the toolbar can count. */
  readonly positionOverrides?: PositionOverrides;
  /**
   * The players whose rows the server added to this projection that the owner has not
   * acknowledged, or null when there are none. They come as a filter rather than a marker: the
   * rows look like every other row, and forty of them in a table of sixteen hundred cannot be
   * found by eye.
   */
  readonly newPlayerIds?: ReadonlySet<number> | null;
  readonly onPositionsChanged?: (change: PositionsChange) => void;
  readonly onPositionsReset?: () => void;
  /**
   * The league these settings were imported from, once there is one. Connecting a league is a
   * call to action while it hasn't happened; afterwards it is provenance, so it moves off the
   * toolbar and into the league menu rather than holding a button of its own forever.
   */
  readonly syncedLeagueName?: string | null;
  readonly onManageSyncRequested?: () => void;
  /**
   * Whether each half of the pool is ordered by its projections or by the owner. Two-way, since
   * the order is edited in the rows and the choice in the menu, and the page above autosaves both.
   */
  readonly rankingControls?: boolean;
  readonly manualRanking?: ManualRanking;
  readonly onManualRankingChange?: (manualRanking: ManualRanking) => void;
  /**
   * Which stats the projection scores, and which utility columns sit beside them. These two are
   * the table's only account of its columns — it used to take an `activeColumns` input carrying
   * the same two sets, and a surface that bound one and not the other got a table that rendered
   * columns its own menus could not change.
   */
  readonly activeScoringColumns?: Set<ScoringStatKey>;
  readonly onActiveScoringColumnsChange?: (columns: Set<ScoringStatKey>) => void;
  readonly activeUtilityColumns?: Set<UtilityStatKey>;
  readonly onActiveUtilityColumnsChange?: (columns: Set<UtilityStatKey>) => void;
  readonly scaleSettings: Record<UtilityStatKey, ScaleConfig>;
  readonly onScaleSettingsChange?: (scaleSettings: Record<UtilityStatKey, ScaleConfig>) => void;
  readonly decimalSettings?: Record<DecimalStatKey, number>;
  readonly onDecimalSettingsChange?: (decimalSettings: Record<DecimalStatKey, number>) => void;
  readonly useDefaultDecimals: boolean;
  readonly onUseDefaultDecimalsChange?: (useDefaultDecimals: boolean) => void;
  /** Set from the page's "Player list updated" notice, which carries the checkbox. */
  readonly newPlayersOnly?: boolean;
  readonly onNewPlayersOnlyChange?: (newPlayersOnly: boolean) => void;
  /** The projected stats as they stand, after every edit: what the page above autosaves. */
  readonly onPlayerProjectionsChange?: (playerProjections: Projection[]) => void;
  /** What Angular projects with `select="[table-actions]"`. */
  readonly tableActions?: ReactNode;
  /** What Angular projects with `select="[table-toolbar-actions]"`. */
  readonly toolbarActions?: ReactNode;
  readonly handle?: Ref<PlayerProjectionsTableHandle>;
}

/**
 * The projection editor's table: Angular's `PlayerProjectionsTableComponent`, its toolbar, its
 * rows and its undo history. The arithmetic — rounding, scoring, sorting, filtering, ranks and
 * tiers — is `ProjectionsTableRows`, which both apps run.
 *
 * Angular's two-way bindings are a value and an `on…Change` callback each: the table keeps its
 * own copy and says when it changes it, and a new value from the page replaces that copy.
 */
export const PlayerProjectionsTable = memo(function PlayerProjectionsTable(
  props: PlayerProjectionsTableProps,
) {
  const {
    players,
    initialProjections = null,
    saveStatus = 'idle',
    maxVisiblePlayers = null,
    showFullSeasonButton = false,
    columnControls = false,
    readOnly = false,
    positionControls = false,
    positionOverrides = NO_POSITION_OVERRIDES,
    newPlayerIds = null,
    syncedLeagueName = null,
    rankingControls = false,
    tableActions,
    toolbarActions,
    handle,
  } = props;

  /** The callbacks as last given, for work that runs after the render that set it up. */
  const callbacks = useRef(props);
  useEffect(() => {
    callbacks.current = props;
  });

  // Angular's `model`s: the page's value, until this table sets its own and says so.
  const [scoringType, setOwnScoringType] = useLinkedState(
    [props.scoringType],
    () => props.scoringType,
  );
  const [statWeights, setOwnStatWeights] = useLinkedState(
    [props.statWeights],
    () => props.statWeights,
  );
  const leagueSizeInput = props.leagueSize ?? DEFAULT_LEAGUE_SIZE;
  const [leagueSize, setOwnLeagueSize] = useLinkedState([leagueSizeInput], () => leagueSizeInput);
  const rosterSlotsInput = props.rosterSlots ?? DEFAULT_ROSTER_SLOTS;
  const [rosterSlots, setOwnRosterSlots] = useLinkedState(
    [rosterSlotsInput],
    () => rosterSlotsInput,
  );
  const minGoalieGamesInput = props.minGoalieGames ?? DEFAULT_MIN_GOALIE_GAMES;
  const [minGoalieGames, setOwnMinGoalieGames] = useLinkedState(
    [minGoalieGamesInput],
    () => minGoalieGamesInput,
  );
  const manualRankingInput = props.manualRanking ?? PROJECTED_RANKING;
  const [manualRanking, setOwnManualRanking] = useLinkedState(
    [manualRankingInput],
    () => manualRankingInput,
  );
  const [scaleSettings, setOwnScaleSettings] = useLinkedState(
    [props.scaleSettings],
    () => props.scaleSettings,
  );
  const decimalSettingsInput = props.decimalSettings ?? DEFAULT_DECIMAL_SETTINGS;
  const [decimalSettings, setOwnDecimalSettings] = useLinkedState(
    [decimalSettingsInput],
    () => decimalSettingsInput,
  );
  const [useDefaultDecimals, setOwnUseDefaultDecimals] = useLinkedState(
    [props.useDefaultDecimals],
    () => props.useDefaultDecimals,
  );
  const newPlayersOnlyInput = props.newPlayersOnly ?? false;
  const [newPlayersOnly, setOwnNewPlayersOnly] = useLinkedState(
    [newPlayersOnlyInput],
    () => newPlayersOnlyInput,
  );
  const scoringColumnsInput = props.activeScoringColumns ?? NO_SCORING_COLUMNS;
  const [activeScoringColumns, setOwnScoringColumns] = useLinkedState(
    [scoringColumnsInput],
    () => scoringColumnsInput,
  );
  const utilityColumnsInput = props.activeUtilityColumns ?? NO_UTILITY_COLUMNS;
  const [activeUtilityColumns, setOwnUtilityColumns] = useLinkedState(
    [utilityColumnsInput],
    () => utilityColumnsInput,
  );

  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const [playerProjections, setOwnPlayerProjections] = useState<Projection[]>(() =>
    initialRows(players, playerMap, initialProjections),
  );

  // Undo/redo history for stat edits and column changes. Snapshots are pushed onto the undo stack
  // before each mutation; consecutive edits to the same cell (same `lastEditSignature`) coalesce
  // into a single step so typing "25" is one undo, not two. Since `ProjectionUpdateRules` only
  // clones the changed player, each snapshot is a cheap array of mostly-shared references.
  //
  // Columns belong in the same history as the stat edits: removing one is a single click in a
  // menu, and it is only a cheap click if Ctrl+Z brings it straight back.
  const [undoStack, setUndoStack] = useState<TableSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<TableSnapshot[]>([]);
  const lastEditSignature = useRef<string | null>(null);
  const fullSeasonEditCounter = useRef(0);
  /**
   * How often the table has set its real columns. Angular's linked signals below follow every
   * set, even two in one go that end where they started (a queued tick flushed by an undo that
   * then takes it back); a React state that ends on the same object looks unchanged. Counting the
   * writes gives the menus' columns the same cue.
   */
  const [scoringColumnWrites, countScoringColumnWrite] = useReducer(increment, 0);
  const [utilityColumnWrites, countUtilityColumnWrite] = useReducer(increment, 0);

  /**
   * The document as it stands, for the changes that follow one another inside one event or one
   * queued flush: each must see the one before, as Angular's signals do. Set with every change, and
   * from every render as it is committed, before the next event can reach a handler.
   */
  const latest = useRef({
    playerProjections,
    activeScoringColumns,
    activeUtilityColumns,
    undoStack,
    redoStack,
    syncedLeagueName,
  });
  useLayoutEffect(() => {
    latest.current = {
      playerProjections,
      activeScoringColumns,
      activeUtilityColumns,
      undoStack,
      redoStack,
      syncedLeagueName,
    };
  });

  const setPlayerProjections = useCallback((next: Projection[]) => {
    latest.current.playerProjections = next;
    setOwnPlayerProjections(next);
  }, []);
  const setActiveScoringColumns = useCallback(
    (next: Set<ScoringStatKey>) => {
      if (Object.is(latest.current.activeScoringColumns, next)) {
        return;
      }
      latest.current.activeScoringColumns = next;
      setOwnScoringColumns(next);
      countScoringColumnWrite();
      callbacks.current.onActiveScoringColumnsChange?.(next);
    },
    [setOwnScoringColumns],
  );
  const setActiveUtilityColumns = useCallback(
    (next: Set<UtilityStatKey>) => {
      if (Object.is(latest.current.activeUtilityColumns, next)) {
        return;
      }
      latest.current.activeUtilityColumns = next;
      setOwnUtilityColumns(next);
      countUtilityColumnWrite();
      callbacks.current.onActiveUtilityColumnsChange?.(next);
    },
    [setOwnUtilityColumns],
  );
  const setUndo = useCallback((next: TableSnapshot[]) => {
    latest.current.undoStack = next;
    setUndoStack(next);
  }, []);
  const setRedo = useCallback((next: TableSnapshot[]) => {
    latest.current.redoStack = next;
    setRedoStack(next);
  }, []);

  // The page autosaves the projected stats, which live here: it hears of every change.
  useEffect(() => {
    callbacks.current.onPlayerProjectionsChange?.(playerProjections);
  }, [playerProjections]);

  const setScoringType = (type: ScoringType) => {
    setOwnScoringType(type);
    callbacks.current.onScoringTypeChange?.(type);
  };
  const setStatWeights = useCallback(
    (weights: Record<ScoringStatKey, number>) => {
      setOwnStatWeights(weights);
      callbacks.current.onStatWeightsChange?.(weights);
    },
    [setOwnStatWeights],
  );
  const setLeagueSize = (size: number) => {
    setOwnLeagueSize(size);
    callbacks.current.onLeagueSizeChange?.(size);
  };
  const setRosterSlots = (slots: RosterSlots) => {
    setOwnRosterSlots(slots);
    callbacks.current.onRosterSlotsChange?.(slots);
  };
  const setMinGoalieGames = (games: number) => {
    setOwnMinGoalieGames(games);
    callbacks.current.onMinGoalieGamesChange?.(games);
  };
  const setManualRanking = (ranking: ManualRanking) => {
    setOwnManualRanking(ranking);
    callbacks.current.onManualRankingChange?.(ranking);
  };
  const setScaleSettings = (settings: Record<UtilityStatKey, ScaleConfig>) => {
    setOwnScaleSettings(settings);
    callbacks.current.onScaleSettingsChange?.(settings);
  };
  const setNewPlayersOnly = (only: boolean) => {
    setOwnNewPlayersOnly(only);
    callbacks.current.onNewPlayersOnlyChange?.(only);
  };

  /** Whether the league settings are unfolded on a phone; the toggle exists at no other width. */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Whether the Stats menu is showing the decimals under the stat picker. */
  const [decimalsOpen, setDecimalsOpen] = useState(false);

  const overriddenPositionCount = positionOverrides.size;

  /**
   * The League setup menu holds the category ranking inputs and, once a league has been imported,
   * where it came from. A points league that has imported nothing leaves it empty — its scoring is
   * the weight row in the table header — so the button is not offered at all.
   */
  const hasLeagueSetup = scoringType === 'category' || !!syncedLeagueName;

  /** The build switch, so the whole control is absent until the feature is turned on. */
  const rankingEnabled = environment.manualRankingEnabled;

  // What the column menus draw. Ticking a stat re-scores the whole player pool and rebuilds every
  // row underneath, which is a few hundred milliseconds of work that would otherwise be done
  // before the browser gets to paint the tick — so the checkbox sits still under the cursor and
  // the click reads as ignored. These run ahead of the real columns instead: the menu redraws from
  // them at once and the table catches up on the next frame. They are linked, so anything that
  // changes the columns from elsewhere — an undo, a league sync, opening another projection —
  // resets them without either side having to know about it.
  const [shownScoringColumns, setShownScoringColumns] = useLinkedState(
    [activeScoringColumns, scoringColumnWrites],
    () => activeScoringColumns,
  );
  const [shownUtilityColumns, setShownUtilityColumns] = useLinkedState(
    [activeUtilityColumns, utilityColumnWrites],
    () => activeUtilityColumns,
  );
  const queuedColumnToggles = useRef<(() => void)[]>([]);
  const pendingFlushTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  /**
   * What the table is actually written and scored with. Identical to the settings above unless
   * the board holds fractions the defaults would round away — the AI projection's lines do, and
   * printing 49.4 goals as 49 threw away both the number and the point of it. See
   * `readableDecimalSettings`. The same object while the places are the same, so the rows drawn
   * with it are not drawn again for an edit that changed none of them.
   */
  const derivedDecimals = useMemo(
    () => readableDecimalSettings(playerProjections, decimalSettings, useDefaultDecimals),
    [playerProjections, decimalSettings, useDefaultDecimals],
  );
  const readableDecimals = useSameValue(derivedDecimals);

  /**
   * A column's decimals set by hand. The menu edits what is on screen, so the settings it hands
   * back already hold every decimal place the defaults were showing; the flag goes off with them,
   * or the defaults would put the fractional column's decimal place straight back.
   */
  const onDecimalSettingsChange = useCallback(
    (settings: Record<DecimalStatKey, number>) => {
      setOwnDecimalSettings(settings);
      callbacks.current.onDecimalSettingsChange?.(settings);
      setOwnUseDefaultDecimals(false);
      callbacks.current.onUseDefaultDecimalsChange?.(false);
    },
    [setOwnDecimalSettings, setOwnUseDefaultDecimals],
  );

  /**
   * The way back from `onDecimalSettingsChange`. One column set by hand switches the defaults off
   * for every column, fractional ones included, so without this a single edit could not be taken
   * back.
   */
  const resetDecimals = () => {
    setOwnDecimalSettings(DEFAULT_DECIMAL_SETTINGS);
    callbacks.current.onDecimalSettingsChange?.(DEFAULT_DECIMAL_SETTINGS);
    setOwnUseDefaultDecimals(true);
    callbacks.current.onUseDefaultDecimalsChange?.(true);
  };

  const [sortColumn, setSortColumn] = useState<SortColumn>('summary');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [positionFilter, setPositionFilterState] = useState<PositionFilterValue>('ALL');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [rookiesOnly, setRookiesOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  /** The players ticked in the search box's list, which the table then shows alone. */
  const [pickedPlayerIds, setPickedPlayerIds] = useState<readonly number[]>([]);
  const [editingPlayerId, setEditingPlayerId] = useState<number | null>(null);
  const [lockedOrder, setLockedOrder] = useState<readonly number[]>([]);

  /** What the columns are narrowed by: the position filter, or failing that the kind picked. */
  const columnFilter = useMemo(
    () => activeColumnRules.columnFilter(positionFilter, pickedPlayerIds, players as Player[]),
    [positionFilter, pickedPlayerIds, players],
  );

  /**
   * The columns can leave with a pick as they can with the position filter, and take the sorted
   * column with them: the same fall back to the ranking, for the same reason. Angular's effect,
   * run as the column filter changes and before the rows are drawn.
   */
  const [sortCheckedFor, setSortCheckedFor] = useState(columnFilter);
  let shownSortColumn = sortColumn;
  let shownSortDirection = sortDirection;
  if (sortCheckedFor !== columnFilter) {
    setSortCheckedFor(columnFilter);
    const columns = { scoring: activeScoringColumns, utility: activeUtilityColumns };
    if (!activeColumnRules.showsSortColumn(sortColumn, columns, columnFilter)) {
      shownSortColumn = 'summary';
      shownSortDirection = defaultSortDirection('summary');
      setSortColumn(shownSortColumn);
      setSortDirection(shownSortDirection);
    }
  }

  const filteredActiveColumns = useMemo(
    () =>
      activeColumnRules.filterAndSortActiveColumns(
        { scoring: activeScoringColumns, utility: activeUtilityColumns },
        columnFilter,
      ),
    [activeScoringColumns, activeUtilityColumns, columnFilter],
  );

  const onSort = useCallback(
    (column: SortColumn) => {
      if (shownSortColumn === column) {
        setSortDirection(shownSortDirection === 'desc' ? 'asc' : 'desc');
      } else {
        setSortColumn(column);
        setSortDirection(defaultSortDirection(column));
      }
    },
    [shownSortColumn, shownSortDirection],
  );

  /**
   * Narrowing to a position can take the sorted column off the screen with it: a board of left
   * wings has no goalie columns to sort by. Rather than leave the rows in an order nothing on
   * screen explains, the sort falls back to the ranking.
   */
  const setPositionFilter = (filter: PositionFilterValue) => {
    setPositionFilterState(filter);
    if (
      activeColumnRules.showsSortColumn(
        shownSortColumn,
        { scoring: activeScoringColumns, utility: activeUtilityColumns },
        filter,
      )
    ) {
      return;
    }
    setSortColumn('summary');
    setSortDirection(defaultSortDirection('summary'));
  };

  /**
   * Ids of this season's rookies, or null while unknown — either still loading or the server
   * declining to say, which it does in any environment without the projection service. Both
   * read the same way here: no marker and no filter, rather than every player a veteran. A read
   * that fails is a decoration gone, and must leave the table standing.
   */
  const rookieRead = useQuery({
    queryKey: ['players', 'rookies'],
    queryFn: getRookieIds,
    gcTime: 0,
  });
  const rookieIds = rookieRead.data ?? null;

  /**
   * The current injury report, or null while unknown — still loading, or a server without
   * the projection service, which reads the same way here: no marker rather than a fit league.
   */
  const injuryRead = useQuery({
    queryKey: ['players', 'injuries'],
    queryFn: getInjuries,
    gcTime: 0,
  });
  const injuries = injuryRead.data ?? null;

  /** Only offer the filter when there is something to filter to. */
  const rookiesAvailable = useMemo(
    () => rows.rookiesAvailable(rookieIds, players),
    [rookieIds, players],
  );
  const availableTeams = useMemo(() => rows.availableTeams(players), [players]);

  /** The rows as they are scored; see `ProjectionsTableRows.roundedProjections`. */
  const roundedProjections = useMemo(
    () => rows.roundedProjections(playerProjections, readableDecimals),
    [playerProjections, readableDecimals],
  );

  const scoredProjections = useMemo(
    () =>
      rows.scoredProjections(playerProjections, roundedProjections, {
        statWeights,
        activeScoringColumns,
        scoringType,
        leagueSize,
        rosterSlots,
        minGoalieGames,
        manualRanking,
      }),
    [
      playerProjections,
      roundedProjections,
      statWeights,
      activeScoringColumns,
      scoringType,
      leagueSize,
      rosterSlots,
      minGoalieGames,
      manualRanking,
    ],
  );

  const realTimeSortedProjections = useMemo(
    () =>
      rows.sorted(scoredProjections, shownSortColumn, shownSortDirection, scoringType, playerMap),
    [scoredProjections, shownSortColumn, shownSortDirection, scoringType, playerMap],
  );

  const filters = useMemo<TableFilters>(
    () => ({
      position: positionFilter,
      team: teamFilter,
      rookieIds,
      rookiesOnly,
      newPlayerIds,
      newPlayersOnly,
    }),
    [positionFilter, teamFilter, rookieIds, rookiesOnly, newPlayerIds, newPlayersOnly],
  );

  const filteredAndSortedProjections = useMemo(
    () => rows.filtered(realTimeSortedProjections, playerMap, filters, players),
    [realTimeSortedProjections, playerMap, filters, players],
  );

  const shownInOrder = useMemo(
    () =>
      !editingPlayerId
        ? filteredAndSortedProjections
        : rows.inLockedOrder(scoredProjections, lockedOrder, playerMap, filters, players),
    [
      editingPlayerId,
      filteredAndSortedProjections,
      scoredProjections,
      lockedOrder,
      playerMap,
      filters,
      players,
    ],
  );

  /** Everyone the table can draw, which is who the search box offers to tick. */
  const pickablePlayers = useMemo<PickablePlayer[]>(
    () =>
      scoredProjections
        .map((sp) => playerMap.get(sp.projection.playerId))
        .filter((player): player is Player => !!player),
    [scoredProjections, playerMap],
  );

  const searchedProjections = useMemo(
    () => rows.searched(shownInOrder, searchTerm, pickedPlayerIds, playerMap),
    [shownInOrder, searchTerm, pickedPlayerIds, playerMap],
  );

  const matchingCount = searchedProjections.length;

  const [visibleCount, setVisibleCount] = useLinkedState(
    [
      searchTerm,
      pickedPlayerIds,
      positionFilter,
      teamFilter,
      rookiesOnly,
      newPlayersOnly,
      shownSortColumn,
      shownSortDirection,
      maxVisiblePlayers,
    ],
    () => maxVisiblePlayers ?? PLAYERS_PER_PAGE,
  );

  const visibleProjections = useMemo(
    () => searchedProjections.slice(0, visibleCount),
    [searchedProjections, visibleCount],
  );

  const hasMore = maxVisiblePlayers === null && visibleCount < matchingCount;

  const overallRanks = useMemo(
    () => rows.overallRanks(scoredProjections, playerMap, scoringType),
    [scoredProjections, playerMap, scoringType],
  );

  /**
   * Whether the # column carries two numbers: the row's place on screen, and the ranking in
   * brackets. It does whenever the table is not the whole pool in ranking order — narrowed by any
   * filter (the position, the team, the rookies) or sorted by another column, since sorted by
   * penalty minutes the "1" is the most penalised player, not the best. In ranking order over the
   * whole pool the two are the same number, and the single one is the ranking already.
   *
   * Narrowing is measured against the ranking rather than asking each filter in turn, so a
   * filter added later is covered by having narrowed the table, without anything here being told
   * about it.
   */
  const showsOverallRank =
    shownSortColumn !== 'summary' ||
    shownSortDirection !== 'desc' ||
    filteredAndSortedProjections.length < overallRanks.size;

  const positionRanks = useMemo(
    () => rows.positionRanks(filteredAndSortedProjections),
    [filteredAndSortedProjections],
  );

  const rankableType: RankedPlayerType | null =
    !rankingEnabled || !rankingControls
      ? null
      : rows.rankableType(
          filteredAndSortedProjections,
          scoredProjections,
          shownSortColumn,
          shownSortDirection,
          manualRanking,
        );

  /** Tier lists per position; see `ProjectionsTableRows.tiers`. */
  const tiers = useMemo(
    () =>
      rows.tiers(
        { scored: scoredProjections, players: playerMap, scoringType, leagueSize, rosterSlots },
        environment.tiersEnabled,
      ),
    [scoredProjections, playerMap, scoringType, leagueSize, rosterSlots],
  );

  /** A tier chip per visible player, for the filtered position or else his strongest one. */
  const tierBadges = useMemo(
    () => rows.tierBadges(tiers, positionFilter, visibleProjections),
    [tiers, positionFilter, visibleProjections],
  );

  /** Which visible rows open a new tier; see `ProjectionsTableRows.tierDividers`. */
  const tierDividers = useMemo(
    () =>
      rows.tierDividers(
        tiers,
        {
          positionFilter,
          sortColumn: shownSortColumn,
          sortDirection: shownSortDirection,
          team: teamFilter,
          term: searchTerm,
          pickedPlayerIds,
        },
        visibleProjections,
      ),
    [
      tiers,
      positionFilter,
      shownSortColumn,
      shownSortDirection,
      teamFilter,
      searchTerm,
      pickedPlayerIds,
      visibleProjections,
    ],
  );

  /** Rank, name, the active stat columns and the summary — what a divider row has to span. */
  const columnCount = 3 + filteredActiveColumns.utility.size + filteredActiveColumns.scoring.size;

  /** Whether the rows draw headshots at all: not while no player in the pool has a picture. */
  const showHeadshots = useMemo(() => hasHeadshots(players as Player[]), [players]);

  /** The phone's short form of each name in the pool, left out wherever two would collide. */
  const shortNameMap = useMemo(() => shortNames(players.map((p) => p.name)), [players]);

  /** Puts a player at a place among his own type, from the # column. */
  const rankState = useRef({ rankableType, filteredAndSortedProjections, manualRanking });
  useLayoutEffect(() => {
    rankState.current = { rankableType, filteredAndSortedProjections, manualRanking };
  });
  const setRank = useCallback(
    ({ playerId, rank }: RankChange) => {
      const {
        rankableType: type,
        filteredAndSortedProjections: shown,
        manualRanking: ranking,
      } = rankState.current;
      if (!type) {
        return;
      }
      const order = orderWithPlayerAt(
        shown.map((sp) => sp.projection.playerId),
        playerId,
        rank,
      );
      const next = withOrder(ranking, type, order);
      setOwnManualRanking(next);
      callbacks.current.onManualRankingChange?.(next);
    },
    [setOwnManualRanking],
  );

  /**
   * The view a type is ranked in: that type alone, in ranking order, with nothing else narrowing
   * it. Taking the owner there beats explaining where it is, and switching a type to their own
   * order is a statement that they mean to start ordering it.
   */
  const showForRanking = (type: RankedPlayerType) => {
    setSearchTerm('');
    setPickedPlayerIds([]);
    setTeamFilter('ALL');
    setRookiesOnly(false);
    setNewPlayersOnly(false);
    setPositionFilter(type === 'goalie' ? 'G' : 'SKATER');
    setSortColumn('summary');
    setSortDirection(defaultSortDirection('summary'));
  };

  const showMore = () => setVisibleCount(visibleCount + PLAYERS_PER_PAGE);

  const focusState = useRef({ editingPlayerId, realTimeSortedProjections });
  useLayoutEffect(() => {
    focusState.current = { editingPlayerId, realTimeSortedProjections };
  });
  const onRowFocusIn = useCallback((playerId: number) => {
    const { editingPlayerId: editing, realTimeSortedProjections: sorted } = focusState.current;
    if (editing === playerId) return;
    setLockedOrder(sorted.map((sp) => sp.projection.playerId));
    setEditingPlayerId(playerId);
  }, []);

  const onRowFocusOut = useCallback((event: FocusEvent<HTMLTableRowElement>) => {
    const relatedTarget = event.relatedTarget as HTMLElement | null;
    const currentTarget = event.currentTarget as HTMLElement;
    if (relatedTarget && currentTarget.contains(relatedTarget)) return;
    setEditingPlayerId(null);
    // Leaving the row ends the current edit run, so re-entering the same cell later starts a
    // fresh undo step instead of coalescing onto the previous one.
    lastEditSignature.current = null;
  }, []);

  const snapshot = useCallback(
    (): TableSnapshot => ({
      playerProjections: latest.current.playerProjections,
      activeScoringColumns: latest.current.activeScoringColumns,
      activeUtilityColumns: latest.current.activeUtilityColumns,
    }),
    [],
  );

  const restore = useCallback(
    (held: TableSnapshot) => {
      setPlayerProjections(held.playerProjections);
      // A step taken before a league was imported must not undo what the league set.
      if (latest.current.syncedLeagueName === null) {
        setActiveScoringColumns(held.activeScoringColumns);
      }
      setActiveUtilityColumns(held.activeUtilityColumns);
    },
    [setPlayerProjections, setActiveScoringColumns, setActiveUtilityColumns],
  );

  const pushHistory = useCallback(
    (signature: string) => {
      const undo = latest.current.undoStack;
      const coalesce = signature === lastEditSignature.current && undo.length > 0;
      if (!coalesce) {
        setUndo([...undo, snapshot()].slice(-MAX_HISTORY));
      }
      setRedo([]);
      lastEditSignature.current = signature;
    },
    [setUndo, setRedo, snapshot],
  );

  const commitEdit = useCallback(
    (signature: string, mutate: (playerProjections: Projection[]) => Projection[]) => {
      pushHistory(signature);
      setPlayerProjections(mutate(latest.current.playerProjections));
    },
    [pushHistory, setPlayerProjections],
  );

  const editState = useRef({ scaleSettings, readableDecimals });
  useLayoutEffect(() => {
    editState.current = { scaleSettings, readableDecimals };
  });

  const onToiKeydown = useCallback(
    ({ playerId, event }: ToiKeydownEvent) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const delta = event.key === 'ArrowUp' ? 1 : -1;
      commitEdit(`${playerId}:toiPerGame`, (projections) =>
        projectionUpdate.applyToiDelta(
          projections,
          playerId,
          delta,
          editState.current.scaleSettings,
        ),
      );
    },
    [commitEdit],
  );

  const onStatInput = useCallback(
    ({ playerId, key, event }: StatInputEvent) => {
      const raw = (event.target as HTMLInputElement).value;
      const parsed = statInfo.isToiStat(key) ? toiRules.parseToi(raw) : parseDecimalInput(raw);
      const decimals = editState.current.readableDecimals;
      const rounded =
        key in decimals ? rows.roundStat(parsed, key as DecimalStatKey, decimals) : parsed;
      let value = statInfo.canStatBeNegative(key) ? rounded : Math.max(0, rounded);
      if (statInfo.isPercentageStat(key)) {
        value = Math.min(100, value);
      }
      commitEdit(`${playerId}:${key}`, (projections) =>
        projectionUpdate.applyStatValue(
          projections,
          playerId,
          key,
          value,
          editState.current.scaleSettings,
        ),
      );
    },
    [commitEdit],
  );

  const applyFullSeasonGames = useCallback(
    (scaleStats: boolean, minGamesToScale: number, scaleGoalies = false) => {
      // A unique signature keeps each "Full season" bulk edit as its own undo step.
      fullSeasonEditCounter.current += 1;
      commitEdit(`full-season:${fullSeasonEditCounter.current}`, (projections) =>
        projectionUpdate.applyFullSeasonGames(
          projections,
          editState.current.scaleSettings,
          scaleStats,
          minGamesToScale,
          scaleGoalies,
        ),
      );
    },
    [commitEdit],
  );

  useImperativeHandle(handle, () => ({ applyFullSeasonGames }), [applyFullSeasonGames]);

  /**
   * Applies every queued column change now. Anything that reads or rewrites the real columns —
   * undo, redo — settles them first rather than racing the frame they are waiting for. Calling it
   * with nothing queued does nothing, which is what lets the frame and the timer below both aim
   * at it without having to know which of them got there first.
   */
  const flushColumnToggles = useCallback(() => {
    pendingFlushTimers.current.forEach((timer) => clearTimeout(timer));
    pendingFlushTimers.current = [];
    const queued = queuedColumnToggles.current;
    queuedColumnToggles.current = [];
    queued.forEach((apply) => apply());
  }, []);

  const scheduleFlush = useCallback(
    (delayMs: number) => {
      const timer = setTimeout(() => flushColumnToggles(), delayMs);
      pendingFlushTimers.current.push(timer);
    },
    [flushColumnToggles],
  );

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
  const queueColumnToggle = useCallback(
    (apply: () => void) => {
      queuedColumnToggles.current.push(apply);
      if (queuedColumnToggles.current.length > 1) {
        return;
      }
      requestAnimationFrame(() => scheduleFlush(0));
      scheduleFlush(COLUMN_APPLY_TIMEOUT_MS);
    },
    [scheduleFlush],
  );

  // A queued column change belongs to a table that is still on screen; leaving the timer to fire
  // into an unmounted one would push a column onto a page that has already moved on.
  useEffect(
    () => () => {
      queuedColumnToggles.current = [];
      pendingFlushTimers.current.forEach((timer) => clearTimeout(timer));
      pendingFlushTimers.current = [];
    },
    [],
  );

  const shownColumns = useRef({ shownScoringColumns, shownUtilityColumns });
  useLayoutEffect(() => {
    shownColumns.current = { shownScoringColumns, shownUtilityColumns };
  });

  const toggleScoringColumn = useCallback(
    (statKey: ScoringStatKey) => {
      const shown = toggledSet(shownColumns.current.shownScoringColumns, statKey);
      shownColumns.current.shownScoringColumns = shown;
      setShownScoringColumns(shown);
      queueColumnToggle(() => {
        pushHistory(`column:scoring:${statKey}`);
        setActiveScoringColumns(toggledSet(latest.current.activeScoringColumns, statKey));
      });
    },
    [setShownScoringColumns, queueColumnToggle, pushHistory, setActiveScoringColumns],
  );

  const toggleUtilityColumn = useCallback(
    (statKey: UtilityStatKey) => {
      const shown = toggledSet(shownColumns.current.shownUtilityColumns, statKey);
      shownColumns.current.shownUtilityColumns = shown;
      setShownUtilityColumns(shown);
      queueColumnToggle(() => {
        pushHistory(`column:utility:${statKey}`);
        setActiveUtilityColumns(toggledSet(latest.current.activeUtilityColumns, statKey));
      });
    },
    [setShownUtilityColumns, queueColumnToggle, pushHistory, setActiveUtilityColumns],
  );

  const toggleScale = (utilityKey: UtilityStatKey) =>
    setScaleSettings({
      ...scaleSettings,
      [utilityKey]: { ...scaleSettings[utilityKey], scale: !scaleSettings[utilityKey].scale },
    });

  const toggleScaleStat = ({
    utilityKey,
    statKey,
  }: {
    utilityKey: UtilityStatKey;
    statKey: ScoringStatKey;
  }) =>
    setScaleSettings({
      ...scaleSettings,
      [utilityKey]: {
        ...scaleSettings[utilityKey],
        scalableStats: toggledSet(scaleSettings[utilityKey].scalableStats, statKey),
      },
    });

  /** An imported league's type is its own; see `syncedLeagueName`. */
  const selectScoringType = (type: ScoringType) => {
    if (syncedLeagueName === null) {
      setScoringType(type);
    }
  };

  const undo = useCallback(() => {
    flushColumnToggles();
    const stack = latest.current.undoStack;
    if (stack.length === 0) return;
    setRedo([...latest.current.redoStack, snapshot()]);
    restore(stack[stack.length - 1]);
    setUndo(stack.slice(0, -1));
    lastEditSignature.current = null;
  }, [flushColumnToggles, setRedo, snapshot, restore, setUndo]);

  const redo = useCallback(() => {
    flushColumnToggles();
    const stack = latest.current.redoStack;
    if (stack.length === 0) return;
    setUndo([...latest.current.undoStack, snapshot()]);
    restore(stack[stack.length - 1]);
    setRedo(stack.slice(0, -1));
    lastEditSignature.current = null;
  }, [flushColumnToggles, setUndo, snapshot, restore, setRedo]);

  // Angular's `(document:keydown)` host listener.
  useEffect(() => {
    const onHistoryKeydown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      const key = event.key.toLowerCase();
      const isUndo = key === 'z' && !event.shiftKey;
      const isRedo = key === 'y' || (key === 'z' && event.shiftKey);
      if (!isUndo && !isRedo) return;

      // Preserve the browser's native text undo in other editable fields (rename, search).
      // The stat cells commit each keystroke straight into projection state, so there is no
      // useful native undo to keep there — handle those here.
      const target = event.target as HTMLElement | null;
      const editable = target?.closest?.('input, textarea, select, [contenteditable="true"]');
      if (editable && !editable.closest('app-stat-input')) return;

      event.preventDefault();
      if (isUndo) {
        undo();
      } else {
        redo();
      }
    };
    document.addEventListener('keydown', onHistoryKeydown);
    return () => document.removeEventListener('keydown', onHistoryKeydown);
  }, [undo, redo]);

  // Angular's `appPinnedTableHeader` and `appTableScroll`, on the one wrapper.
  const [wrapper, setWrapper] = useState<HTMLDivElement | null>(null);
  usePinnedTableHeader(wrapper);
  useTableScroll(wrapper, 'Player projections');

  const onPositionsChanged = useCallback(
    (change: PositionsChange) => callbacks.current.onPositionsChanged?.(change),
    [],
  );
  const onPositionsReset = useCallback(() => callbacks.current.onPositionsReset?.(), []);

  const leagueMenu = (
    <LeagueSettingsMenu
      scoringType={scoringType}
      syncedLeagueName={syncedLeagueName}
      onManageSync={() => callbacks.current.onManageSyncRequested?.()}
      leagueSize={leagueSize}
      onLeagueSizeChange={setLeagueSize}
      rosterSlots={rosterSlots}
      onRosterSlotsChange={setRosterSlots}
      minGoalieGames={minGoalieGames}
      onMinGoalieGamesChange={setMinGoalieGames}
    />
  );

  // Decimals ride along under the stat picker: how a stat's numbers are printed is the one other
  // question asked of every column at once, and on its own it was a toolbar button on a row by
  // itself for a setting most people never open. Folded, so the picker keeps its height.
  const columnsMenu = (
    <div className={cx('stats-menu')}>
      <ColumnsMenu
        activeScoringColumns={shownScoringColumns}
        activeUtilityColumns={shownUtilityColumns}
        lockedBy={syncedLeagueName}
        onScoringToggled={toggleScoringColumn}
        onUtilityToggled={toggleUtilityColumn}
      />
      <button
        type="button"
        className={cx('decimals-toggle')}
        aria-controls="stats-menu-decimals"
        aria-expanded={decimalsOpen}
        onClick={() => setDecimalsOpen(!decimalsOpen)}
      >
        <Icon name="decimals" />
        Decimals
        <Icon name="chevron-down" size={14} className={cx('decimals-toggle-chevron')} />
      </button>
      {decimalsOpen ? (
        <DecimalsMenu
          id="stats-menu-decimals"
          scoringColumns={shownScoringColumns}
          utilityColumns={shownUtilityColumns}
          decimalSettings={readableDecimals}
          usingDefaults={useDefaultDecimals}
          onDecimalSettingsChange={onDecimalSettingsChange}
          onResetToDefaults={resetDecimals}
        />
      ) : null}
    </div>
  );

  const rankingMenu = (
    <RankingMenu
      ranking={manualRanking}
      onRankingChange={setManualRanking}
      rankableType={rankableType}
      onRankRequested={showForRanking}
    />
  );

  return (
    <app-player-projections-table className={styles['host']}>
      <section className={cx('table-section')}>
        <div className={cx('table-header', columnControls && 'table-header--stacked')}>
          <div className={cx('table-title')}>
            <h2>Player projections</h2>
            {/* History and save status are both about the projection as a document rather than
                about the table below, so they read as one cluster instead of two unrelated ends
                of the row. */}
            {!readOnly ? (
              <div className={cx('doc-state')}>
                <div className={cx('history-controls')}>
                  {/* Drawn rather than typed: ↶/↷ have no glyph in several of the UI fonts
                      Windows and Android fall back to, so they arrive as a box or as a
                      differently-weighted arrow than the rest of the toolbar's icons. */}
                  <Tooltip text="Undo (Ctrl+Z)">
                    <button
                      type="button"
                      className={cx('btn btn-secondary btn-sm history-btn')}
                      disabled={undoStack.length === 0}
                      aria-label="Undo last change"
                      onClick={undo}
                    >
                      <Icon name="undo" />
                    </button>
                  </Tooltip>
                  <Tooltip text="Redo (Ctrl+Shift+Z)">
                    <button
                      type="button"
                      className={cx('btn btn-secondary btn-sm history-btn')}
                      disabled={redoStack.length === 0}
                      aria-label="Redo change"
                      onClick={redo}
                    >
                      <Icon name="redo" />
                    </button>
                  </Tooltip>
                </div>
                <span className={cx('save-status', saveStatus === 'error' && 'save-status--error')}>
                  {saveStatusText(saveStatus)}
                </span>
              </div>
            ) : null}
            {tableActions}
          </div>
          <div className={cx('table-controls')}>
            {columnControls ? (
              <>
                {/* On a phone the settings fold behind this one button. They are touched once
                    per projection, not while scrolling the table, and open they took four rows
                    of a screen that has five to give. Desktop never draws it: there the group
                    fits on one line. */}
                <button
                  type="button"
                  className={cx('btn btn-secondary btn-sm settings-toggle')}
                  aria-controls="league-settings"
                  aria-expanded={settingsOpen}
                  onClick={() => setSettingsOpen(!settingsOpen)}
                >
                  <Icon name="sliders" />
                  League settings
                  <Icon name="chevron-down" size={14} className={cx('settings-toggle-chevron')} />
                </button>
                <div
                  className={cx('league-controls', settingsOpen && 'league-controls--open')}
                  id="league-settings"
                >
                  <Tooltip text={syncedLeagueName ? 'Set by ' + syncedLeagueName : null}>
                    <div className={cx('segmented')} role="group" aria-label="League type">
                      <button
                        type="button"
                        aria-pressed={scoringType === 'points'}
                        disabled={syncedLeagueName !== null && scoringType !== 'points'}
                        onClick={() => selectScoringType('points')}
                      >
                        Points
                      </button>
                      <button
                        type="button"
                        aria-pressed={scoringType === 'category'}
                        disabled={syncedLeagueName !== null && scoringType !== 'category'}
                        onClick={() => selectScoringType('category')}
                      >
                        Category
                      </button>
                    </div>
                  </Tooltip>

                  {/* A points league sets its scoring in the weight row under the column
                      headings, so there is nothing behind this button unless the projection
                      ranks by category or has a league to re-sync. An affordance with an empty
                      menu behind it is worse than none. */}
                  {hasLeagueSetup ? (
                    <Popover
                      trigger={
                        <button
                          type="button"
                          className={cx('btn btn-secondary btn-sm league-setup-btn')}
                        >
                          <Icon name="sliders" />
                          League setup
                        </button>
                      }
                    >
                      {leagueMenu}
                    </Popover>
                  ) : null}

                  {/* Which stats are active is what the projection is scored on, not merely what
                      the table shows, so the picker belongs with the settings that shape the
                      ranking. */}
                  <Popover
                    trigger={
                      <button type="button" className={cx('btn btn-secondary btn-sm')}>
                        <Icon name="columns" />
                        Stats
                      </button>
                    }
                  >
                    {columnsMenu}
                  </Popover>

                  {/* Beside Stats, because the two answer the same question: Stats is what the
                      ranking is computed from, and this is whether it is computed at all. */}
                  {rankingEnabled && rankingControls ? (
                    <Popover
                      trigger={
                        <button type="button" className={cx('btn btn-secondary btn-sm')}>
                          <Icon name="list-ordered" />
                          Ranking
                        </button>
                      }
                    >
                      {rankingMenu}
                    </Popover>
                  ) : null}

                  {/* Last in the group, and deliberately: this slot is a call to action while no
                      league has been imported and the league's name afterwards, so it is the one
                      item here whose width changes. Ahead of the buttons it would shove them
                      sideways the moment a league was connected or renamed. */}
                  {toolbarActions}
                </div>
              </>
            ) : null}

            <div className={cx('filter-controls')}>
              <PlayerPicker
                className={cx('search-control')}
                inputId="player-search"
                players={pickablePlayers}
                term={searchTerm}
                onTermChange={setSearchTerm}
                picked={pickedPlayerIds}
                onPickedChange={setPickedPlayerIds}
              />
              <PositionFilter value={positionFilter} onValueChange={setPositionFilter} />
              {availableTeams.length ? (
                <TeamFilter
                  teams={availableTeams}
                  value={teamFilter}
                  onValueChange={setTeamFilter}
                />
              ) : null}
              {/* Only here once there is something to undo: a control that says "reset" over an
                  untouched pool is a question nobody asked. */}
              {overriddenPositionCount ? (
                <div className={cx('filter-control position-overrides')}>
                  <span className={cx('position-overrides-count')}>
                    {overriddenPositionCount}{' '}
                    {overriddenPositionCount === 1 ? 'position' : 'positions'} changed
                  </span>
                  <Tooltip text="Reset all players to their default positions">
                    <button
                      type="button"
                      className={cx('btn btn-secondary btn-sm')}
                      onClick={onPositionsReset}
                    >
                      Reset all positions
                    </button>
                  </Tooltip>
                </div>
              ) : null}
              {rookiesAvailable ? (
                <div className={cx('filter-control filter-control--check')}>
                  <label htmlFor="rookies-only">
                    <input
                      id="rookies-only"
                      type="checkbox"
                      checked={rookiesOnly}
                      onChange={() => setRookiesOnly(!rookiesOnly)}
                    />
                    Rookies only
                  </label>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div className={cx('table-scroll')}>
          <div className={cx('table-wrapper table-wrapper--compact-identity')} ref={setWrapper}>
            <table>
              <ProjectionsTableHeader
                activeColumns={filteredActiveColumns}
                scoringType={scoringType}
                statWeights={statWeights}
                onStatWeightsChange={setStatWeights}
                decimalSettings={readableDecimals}
                onDecimalSettingsChange={onDecimalSettingsChange}
                sortColumn={shownSortColumn}
                sortDirection={shownSortDirection}
                showFullSeasonButton={showFullSeasonButton}
                columnControls={columnControls}
                readonly={readOnly}
                showWeights={readOnly}
                lockedBy={syncedLeagueName}
                allActiveScoringColumns={activeScoringColumns}
                scaleSettings={scaleSettings}
                onSort={onSort}
                onScoringColumnToggled={toggleScoringColumn}
                onUtilityColumnToggled={toggleUtilityColumn}
                onScaleToggled={toggleScale}
                onScaleStatToggled={toggleScaleStat}
                onFullSeason={() => callbacks.current.onFullSeasonRequested?.()}
              />
              <tbody>
                {visibleProjections.map((sp) => {
                  const playerId = sp.projection.playerId;
                  const tier = tierDividers.get(playerId);
                  return (
                    <TableRows
                      key={playerId}
                      tier={tier}
                      columnCount={columnCount}
                      sp={sp}
                      player={playerMap.get(playerId)!}
                      shortName={shortNameMap.get(playerMap.get(playerId)!.name) ?? null}
                      tierBadge={tierBadges.get(playerId) ?? null}
                      positionRank={positionRanks.get(playerId)!}
                      totalRank={showsOverallRank ? (overallRanks.get(playerId) ?? null) : null}
                      readOnly={readOnly}
                      rankEditable={!readOnly && rankableType !== null}
                      showHeadshot={showHeadshots}
                      rookie={rookieIds?.has(playerId) ?? false}
                      injury={injuries?.get(playerId) ?? null}
                      activeColumns={filteredActiveColumns}
                      scoringType={scoringType}
                      decimalSettings={readableDecimals}
                      isEditing={editingPlayerId === playerId}
                      positionsEditable={positionControls}
                      positionsOverridden={positionOverrides.has(playerId)}
                      positionsOverriddenCount={overriddenPositionCount}
                      onFocusIn={onRowFocusIn}
                      onFocusOut={onRowFocusOut}
                      onStatInput={onStatInput}
                      onPositionsChanged={onPositionsChanged}
                      onPositionsReset={onPositionsReset}
                      onToiKeydown={onToiKeydown}
                      onRankChanged={setRank}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        {matchingCount === 0 ? (
          // "Nothing here" and "nothing matches what you typed" are different problems with
          // different fixes, and saying the latter for both is what an emptied projection
          // looked like.
          <p className={cx('table-empty')}>
            {playerProjections.length === 0
              ? 'No players in this projection.'
              : 'No players match your search.'}
          </p>
        ) : (
          <div className={cx('table-footer')}>
            <span className={cx('result-count')}>
              Showing {visibleProjections.length} of {matchingCount}
            </span>
            {hasMore ? (
              <button type="button" className={cx('btn btn-primary')} onClick={showMore}>
                Show more
              </button>
            ) : null}
          </div>
        )}
      </section>
    </app-player-projections-table>
  );
});

/** A row, with the tier divider that opens its tier when it does. */
function TableRows({
  tier,
  columnCount,
  sp,
  readOnly,
  ...row
}: {
  readonly tier: number | undefined;
  readonly columnCount: number;
  readonly sp: ScoredProjection;
  readonly readOnly: boolean;
} & Omit<
  Parameters<typeof PlayerRow>[0],
  'projection' | 'playerScore' | 'belowMinGames' | 'readonly'
>) {
  return (
    <>
      {tier ? (
        <tr className={cx('tier-divider-row')}>
          <td className={cx('tier-divider-cell')} colSpan={columnCount}>
            <span className={cx('tier-divider-label')}>Tier {tier}</span>
          </td>
        </tr>
      ) : null}
      <PlayerRow
        {...row}
        projection={sp.projection}
        playerScore={sp.score}
        belowMinGames={!sp.qualified}
        readonly={readOnly}
      />
    </>
  );
}

function increment(count: number): number {
  return count + 1;
}

/** The save status's words: Angular's `@switch`, nothing at all while idle. */
function saveStatusText(saveStatus: SaveStatus): ReactNode {
  switch (saveStatus) {
    case 'saving':
      return <LoadingIndicator variant="inline" label="Saving" />;
    case 'saved':
      return 'Saved';
    case 'error':
      return "Couldn't save. Your changes are still unsaved.";
    default:
      return null;
  }
}

/**
 * The projections a table opens with: the page's, squared with the pool, or each player's own
 * line when the page has none. An empty pool is not "every one of these players left the league",
 * it is "we do not know the league". Filtering against it would discard the whole projection, and
 * the editor is not supposed to render at all in that state (see the editor's error state) — this
 * guard is what makes the table safe on its own if it ever does.
 */
function initialRows(
  players: readonly Player[],
  playerMap: Map<number, Player>,
  initial: Projection[] | null,
): Projection[] {
  if (initial) {
    if (playerMap.size === 0) {
      return initial;
    }
    return initial
      .filter((projection) => playerMap.has(projection.playerId))
      .map((projection) => squaredWithPool(projection, playerMap.get(projection.playerId)));
  }
  return players.map((player) => ownLine(player));
}

/** `value`, or the one held before it while the two hold the same numbers under the same keys. */
function useSameValue<T extends Record<string, number>>(value: T): T {
  const [held, setHeld] = useState(value);
  if (held !== value && !sameNumbers(held, value)) {
    setHeld(value);
    return value;
  }
  return held;
}

function sameNumbers(first: Record<string, number>, second: Record<string, number>): boolean {
  const keys = Object.keys(first);
  return (
    keys.length === Object.keys(second).length &&
    keys.every((key) => Object.is(first[key], second[key]))
  );
}
