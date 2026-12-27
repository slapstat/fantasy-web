import { useMemo, useState } from 'react';
import type { SharedProjectionResponse } from '../../../src/app/api/models/shared-projection-response';
import {
  DEFAULT_DECIMAL_SETTINGS,
  type DecimalStatKey,
} from '../../../src/app/draft-projection/projection-settings-section/model';
import { readableDecimalSettings } from '../../../src/app/draft-projection/projection-settings-section/model-decimals';
import type {
  ActiveColumns,
  PositionFilter,
  SortColumn,
  SortDirection,
} from '../../../src/app/models/projection.model';
import { defaultSortDirection } from '../../../src/app/models/sorting';
import type { ScoringStatKey, SkaterUtilityStatKey } from '../../../src/app/models/stat-key.model';
import { ActiveColumnRules } from '../../../src/app/services/active-columns';
import { PositionFilterRules } from '../../../src/app/services/position-filter';
import { StatInfo } from '../../../src/app/services/stat-info';
import {
  arrangeSharedRows,
  ROW_STEPS,
  showMoreLabel,
  toSharedRow,
} from '../../../src/app/shared-projection/shared-board-rows';
import { hasHeadshots } from '../../../src/app/shared/player-headshot/has-headshots';
import type { PickablePlayer } from '../../../src/app/shared/player-picker/player-filter';
import { useLinkedState } from '../../shared/linked-state';

const activeColumnRules = new ActiveColumnRules(new PositionFilterRules(), new StatInfo());

const NONE_PICKED: readonly number[] = [];

/**
 * How the reader has arranged a shared board: the filters, the sort and the step of rows on
 * screen, and everything the table draws from them. The half of Angular's
 * `SharedProjectionComponent` that asks nothing of the server: every reader holds the whole board.
 *
 * The published rank and value are drawn as they are. They were worked out against the owner's
 * whole player pool, and working them out again here would print other numbers than were shared.
 */
export function useSharedBoard(board: SharedProjectionResponse | undefined) {
  const [positionFilter, setPositionFilter] = useState<PositionFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  /** The players ticked in the search box's list, which the board then shows alone. */
  const [pickedPlayerIds, setPickedPlayerIds] = useState(NONE_PICKED);
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [rookiesOnly, setRookiesOnly] = useState(false);
  const [sort, setSort] = useState<{
    readonly column: SortColumn;
    readonly direction: SortDirection;
  }>({ column: 'summary', direction: 'desc' });

  const settings = board?.data.settings;
  const scoringType = settings?.scoringType ?? 'points';
  const rows = useMemo(() => (board?.data.players ?? []).map(toSharedRow), [board]);

  /** Everyone on the board, which is who the search box offers to tick. */
  const pickablePlayers = useMemo<PickablePlayer[]>(
    () =>
      rows.map(({ shared }) => ({
        id: shared.playerId,
        name: shared.name,
        teamAbbrev: shared.teamAbbrev,
      })),
    [rows],
  );

  const activeColumns = useMemo<ActiveColumns>(
    () => ({
      scoring: new Set((settings?.activeScoringColumns ?? []) as ScoringStatKey[]),
      utility: new Set((settings?.activeUtilityColumns ?? []) as SkaterUtilityStatKey[]),
    }),
    [settings],
  );

  /** What the columns are narrowed by: the position filter, or failing that the kind picked. */
  const columnFilter = useMemo(
    () =>
      activeColumnRules.columnFilter(
        positionFilter,
        pickedPlayerIds,
        rows.map(({ shared }) => ({ id: shared.playerId, type: shared.type })),
      ),
    [positionFilter, pickedPlayerIds, rows],
  );

  /**
   * The columns a filtered board still has values for: goalie columns against a screen of left
   * wings are columns of dashes.
   */
  const filteredActiveColumns = useMemo(
    () => activeColumnRules.filterAndSortActiveColumns(activeColumns, columnFilter),
    [activeColumns, columnFilter],
  );

  // Narrowing to a position, or to a pick, can take the sorted column off the screen with it.
  // Rather than leave the rows in an order nothing on screen explains, the sort falls back to the
  // published ranking. Set while rendering, as Angular's effect ran before its draw.
  const [checkedFilter, setCheckedFilter] = useState(columnFilter);
  let { column: sortColumn, direction: sortDirection } = sort;
  if (checkedFilter !== columnFilter) {
    setCheckedFilter(columnFilter);
    if (!activeColumnRules.showsSortColumn(sortColumn, activeColumns, columnFilter)) {
      sortColumn = 'summary';
      sortDirection = defaultSortDirection('summary');
      setSort({ column: sortColumn, direction: sortDirection });
    }
  }

  /**
   * A position chosen checks the sort whether or not it changes the columns: they can have left
   * with the board itself, read again after its author changed it.
   */
  const choosePosition = (filter: PositionFilter) => {
    setPositionFilter(filter);
    if (!activeColumnRules.showsSortColumn(sortColumn, activeColumns, filter)) {
      setSort({ column: 'summary', direction: defaultSortDirection('summary') });
    }
  };

  const onSort = (column: SortColumn) =>
    setSort((current) =>
      current.column === column
        ? { column, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { column, direction: defaultSortDirection(column) },
    );

  /** Nobody being a rookie and nobody being able to say read the same here: no filter, no mark. */
  const rookieIds = useMemo(() => new Set(board?.rookieIds ?? []), [board]);

  const sortedRows = useMemo(
    () =>
      arrangeSharedRows(
        rows,
        {
          position: positionFilter,
          search: searchTerm,
          picked: new Set(pickedPlayerIds),
          team: teamFilter,
          rookiesOnly,
          rookieIds,
        },
        sortColumn,
        sortDirection,
      ),
    [
      rows,
      positionFilter,
      searchTerm,
      pickedPlayerIds,
      teamFilter,
      rookiesOnly,
      rookieIds,
      sortColumn,
      sortDirection,
    ],
  );

  /**
   * Which of `ROW_STEPS` is on screen. Back to the first whenever the pool or its order changes: a
   * page grown deep under one sort is nothing to hold on to once the rows underneath it move.
   */
  const [rowStep, setRowStep] = useLinkedState(
    [
      positionFilter,
      searchTerm,
      pickedPlayerIds,
      teamFilter,
      rookiesOnly,
      sortColumn,
      sortDirection,
    ],
    () => 0,
  );
  const visibleCount = ROW_STEPS[rowStep];
  const visibleRows = useMemo(() => sortedRows.slice(0, visibleCount), [sortedRows, visibleCount]);

  /**
   * Where each row sits in the table as the reader has arranged it: sorted by penalty minutes, the
   * most penalised player is 1, the next 2, whatever the board ranked them.
   */
  const places = useMemo(
    () => new Map(sortedRows.map((row, index) => [row.shared.playerId, index + 1])),
    [sortedRows],
  );

  /**
   * The published board's own decimals, and a place after the point for any column whose numbers
   * have one: a shared board has to read as the board it was.
   */
  const decimalSettings = useMemo(
    () =>
      readableDecimalSettings(
        rows.map((row) => row.projection),
        {
          ...DEFAULT_DECIMAL_SETTINGS,
          ...((settings?.decimalSettings ?? {}) as Record<DecimalStatKey, number>),
        },
        settings?.useDefaultDecimals ?? true,
      ),
    [rows, settings],
  );

  const matchingCount = sortedRows.length;

  return {
    positionFilter,
    setPositionFilter: choosePosition,
    searchTerm,
    setSearchTerm,
    pickedPlayerIds,
    setPickedPlayerIds,
    teamFilter,
    setTeamFilter,
    rookiesOnly,
    setRookiesOnly,
    pickablePlayers,
    /** The teams and the rookies the controls offer, as the BFF reads them off the board. */
    availableTeams: board?.teams ?? [],
    rookiesAvailable: rookieIds.size > 0,
    matchingCount,
    hasLess: rowStep > 0,
    hasMore: visibleCount < matchingCount,
    showMoreLabel: showMoreLabel(rowStep, matchingCount),
    showMore: () => setRowStep(Math.min(rowStep + 1, ROW_STEPS.length - 1)),
    showLess: () => setRowStep(Math.max(rowStep - 1, 0)),
    /** What the table is handed. */
    table: {
      rows: visibleRows,
      places,
      // The place on screen and the published rank are then one number, said once.
      inPublishedOrder:
        sortColumn === 'summary' &&
        sortDirection === defaultSortDirection('summary') &&
        matchingCount === rows.length,
      rookieIds,
      showHeadshots: hasHeadshots(board?.data.players ?? []),
      activeColumns: filteredActiveColumns,
      scoringType,
      /** The weights the published totals were scored with: the weight row says them. */
      statWeights: (settings?.statWeights ?? {}) as Record<ScoringStatKey, number>,
      decimalSettings,
      sortColumn,
      sortDirection,
      onSort,
    },
  };
}
