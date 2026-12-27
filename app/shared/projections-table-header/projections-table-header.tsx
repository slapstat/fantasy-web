import { type ChangeEvent, type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react';
import {
  DECIMALS_RANGE,
  isDecimalColumn,
  isUtilityColumn,
  sortIndicatorFor,
  utilityTooltipFor,
  WEIGHT_STEP,
} from '../../../src/app/draft-projection/player-projections-table/projections-table-header/projections-table-header-rules';
import {
  type DecimalStatKey,
  type ScaleConfig,
  scalableScoringStatsFor,
} from '../../../src/app/draft-projection/projection-settings-section/model';
import { MAX_DECIMAL_SETTING } from '../../../src/app/draft-projection/projection-settings-section/model-decimals';
import type {
  ActiveColumns,
  ScoringType,
  SortColumn,
  SortDirection,
} from '../../../src/app/models/projection.model';
import {
  SCORING_STAT_KEYS,
  type ScoringStatKey,
  type StatKey,
  type UtilityStatKey,
} from '../../../src/app/models/stat-key.model';
import { STAT_FULL_NAMES, STAT_LABELS } from '../../../src/app/pipes/stat-names';
import { StatInfo } from '../../../src/app/services/stat-info';
import { steppedDecimalInput, typedNumber } from '../../../src/app/shared/decimal-input';
import { settleWholeField, typedWhole } from '../../../src/app/shared/whole-number-field';
import { useBoundValue } from '../bound-value';
import { moduleClasses } from '../class-names';
import { HelpTip } from '../help-tip/help-tip';
import { Icon } from '../icon/icon';
import { Popover } from '../popover/popover';
import { ToggleSwitch } from '../toggle-switch/toggle-switch';
import { Tooltip } from '../tooltip/tooltip';
import styles from './projections-table-header.module.css';

const cx = moduleClasses(styles);

const statInfo = new StatInfo();

const NO_SCORING_COLUMNS: ReadonlySet<ScoringStatKey> = new Set();

export interface ProjectionsTableHeaderProps {
  /** The columns actually rendered — already filtered by the table's position filter. */
  readonly activeColumns: ActiveColumns;
  readonly scoringType: ScoringType;
  readonly statWeights: Record<ScoringStatKey, number>;
  readonly onStatWeightsChange?: (statWeights: Record<ScoringStatKey, number>) => void;
  readonly decimalSettings: Record<DecimalStatKey, number>;
  readonly onDecimalSettingsChange?: (decimalSettings: Record<DecimalStatKey, number>) => void;
  readonly sortColumn: SortColumn;
  readonly sortDirection: SortDirection;
  readonly onSort?: (column: SortColumn) => void;
  readonly showFullSeasonButton?: boolean;
  /** A shared page shows the same header, minus the rows that exist to change things. */
  readonly readonly?: boolean;
  /**
   * Whether the column headings sort the table. Off for a surface holding only part of the board
   * — sorting rows that are already a slice of it would answer with the wrong players, and a
   * heading that looks clickable and isn't is worse than one that never offered.
   */
  readonly sortable?: boolean;
  /**
   * Whether a read-only table still shows what the totals were scored with. The weight row is
   * normally a row of inputs and goes with them, but a table read for its totals and nothing else
   * — the new-projection page's preview — leaves the reader with a Total Points column and no way
   * to know 4.5 a goal from 6. Shown as text there; a table that can be edited is unaffected.
   */
  readonly showWeights?: boolean;
  /**
   * Whether a read-only table still lets the weights be changed. The draft picker previews a
   * board nobody can edit the numbers of, but it is where the league a draft is ranked by gets
   * set, and the weights belong under the columns they weight there as much as in the editor.
   */
  readonly editableWeights?: boolean;
  /**
   * The league the scoring was imported from, which then owns the weights and which stats score:
   * the weights read as text, as on a read-only table, and a scoring column cannot be removed.
   * Null while the scoring is the user's.
   */
  readonly lockedBy?: string | null;
  readonly onFullSeason?: () => void;
  /**
   * Per-column settings live on the column itself instead of a separate panel. Off by default so
   * surfaces that keep the settings panel (the landing demo) render exactly as before.
   */
  readonly columnControls?: boolean;
  /**
   * Unfiltered, unlike `activeColumns`: which scoring stats a utility column may scale depends on
   * what the projection tracks, not on what the current position filter leaves visible.
   */
  readonly allActiveScoringColumns?: ReadonlySet<ScoringStatKey>;
  readonly scaleSettings?: Record<UtilityStatKey, ScaleConfig> | null;
  /**
   * What GP counts over, where that is not a whole season. The leaderboard measures a chosen
   * stretch of the schedule, so 14 there means fourteen games *of that stretch* — a different
   * claim from fourteen games of a year, and the one the reader has to have to read the row.
   * Named by the caller rather than inferred, since only the caller knows what it picked.
   */
  readonly gamesPlayedScope?: string | null;
  readonly onScoringColumnToggled?: (statKey: ScoringStatKey) => void;
  readonly onUtilityColumnToggled?: (statKey: UtilityStatKey) => void;
  readonly onScaleToggled?: (statKey: UtilityStatKey) => void;
  readonly onScaleStatToggled?: (toggled: {
    utilityKey: UtilityStatKey;
    statKey: ScoringStatKey;
  }) => void;
}

/**
 * The projection tables' column headings, with the stat weights under them: Angular's
 * `<thead app-projections-table-header>`. It is the `<thead>` itself, which `appPinnedTableHeader`
 * translates as one unit, so it renders the `<thead>` with the host's attribute and classes; give
 * it as the table's first child.
 */
export function ProjectionsTableHeader({
  activeColumns,
  scoringType,
  statWeights,
  onStatWeightsChange,
  decimalSettings,
  onDecimalSettingsChange,
  sortColumn,
  sortDirection,
  onSort,
  showFullSeasonButton = false,
  readonly = false,
  sortable = true,
  showWeights = false,
  editableWeights = false,
  lockedBy = null,
  onFullSeason,
  columnControls = false,
  allActiveScoringColumns = NO_SCORING_COLUMNS,
  scaleSettings = null,
  gamesPlayedScope = null,
  onScoringColumnToggled,
  onUtilityColumnToggled,
  onScaleToggled,
  onScaleStatToggled,
}: ProjectionsTableHeaderProps) {
  /** Which column's "stats to scale" list is expanded; only one menu is open at a time. */
  const [expandedScaleList, setExpandedScaleList] = useState<UtilityStatKey | null>(null);

  /** Whether the weights are drawn as fields; see `readonly`, `editableWeights` and `lockedBy`. */
  const weightsEditable = (!readonly || editableWeights) && lockedBy === null;
  /**
   * A shared page renders this same header, so the two flags are resolved in one place: nothing
   * that edits the projection may appear on a read-only surface, whatever it passes in.
   */
  const showColumnControls = columnControls && !readonly;
  const summaryLabel = scoringType === 'points' ? 'Total Points' : 'Z-Score';
  /** No utility columns, nothing to divide the header into — the rule would sit at its left edge. */
  const hasUtilityColumns = activeColumns.utility.size > 0;
  const utilityColumns = [...activeColumns.utility];
  const scoringColumns = [...activeColumns.scoring];

  const sortIndicator = (column: SortColumn) => sortIndicatorFor(column, sortColumn, sortDirection);
  const sort = (column: SortColumn) => onSort?.(column);

  const setWeight = (statKey: ScoringStatKey, weight: number) =>
    onStatWeightsChange?.({ ...statWeights, [statKey]: weight });

  const columnMenu = (col: StatKey) => (
    <ColumnMenu
      col={col}
      showFullSeasonButton={showFullSeasonButton}
      onFullSeason={onFullSeason}
      decimals={isDecimalColumn(col) ? decimalSettings[col] : 0}
      onDecimals={(statKey, decimals) =>
        onDecimalSettingsChange?.({ ...decimalSettings, [statKey]: decimals })
      }
      scaleSettings={scaleSettings}
      onScaleToggled={onScaleToggled}
      onScaleStatToggled={onScaleStatToggled}
      allActiveScoringColumns={allActiveScoringColumns}
      expanded={expandedScaleList === col}
      onToggleScaleList={(utilityKey) =>
        setExpandedScaleList((open) => (open === utilityKey ? null : utilityKey))
      }
      canRemove={isUtilityColumn(col) || lockedBy === null}
      onRemove={() => {
        if (isUtilityColumn(col)) {
          onUtilityColumnToggled?.(col);
        } else {
          onScoringColumnToggled?.(col);
        }
      }}
    />
  );

  const menuTrigger = (col: StatKey) =>
    showColumnControls && (
      <Popover
        trigger={
          <button
            type="button"
            className={cx('th-menu')}
            aria-label={'Column settings for ' + STAT_LABELS[col]}
          >
            <Icon name="more-vertical" />
          </button>
        }
      >
        {columnMenu(col)}
      </Popover>
    );

  const sortButton = (col: StatKey, tooltip: string | null) =>
    sortable ? (
      <Tooltip text={tooltip}>
        <button type="button" className={cx('th-sort')} onClick={() => sort(col)}>
          <span className={cx('sort-arrow')}>
            {sortIndicator(col) && <Icon name={sortIndicator(col)!} size={14} />}
          </span>
          {STAT_LABELS[col]}
        </button>
      </Tooltip>
    ) : (
      <Tooltip text={tooltip}>
        <span className={cx('th-sort th-sort--static')}>{STAT_LABELS[col]}</span>
      </Tooltip>
    );

  return (
    <thead
      app-projections-table-header=""
      className={cx(styles['host'], showColumnControls && 'has-column-menus')}
    >
      <tr>
        <th className={cx('col-rank')}>#</th>
        <th
          className={cx(
            'col-name',
            sortable && 'sortable',
            sortable && sortColumn === 'name' && 'sorted',
          )}
          onClick={() => sortable && sort('name')}
        >
          Player{' '}
          {sortable && (
            <span className={cx('sort-arrow sort-arrow--trailing')}>
              {sortIndicator('name') && <Icon name={sortIndicator('name')!} size={14} />}
            </span>
          )}
        </th>
        {utilityColumns.map((col) => (
          <th
            key={col}
            className={cx('col-utility col-stat', sortable && sortColumn === col && 'sorted')}
          >
            <span className={cx('th-inner')}>
              {sortButton(col, utilityTooltipFor(col, scaleSettings, gamesPlayedScope))}
              {/* Without column menus there is nowhere else for the bulk "full season" action to
                  live, so it stays a pill in the header for those surfaces. */}
              {showFullSeasonButton && col === 'gp' && !showColumnControls && (
                <Tooltip text="Set every skater to 84 games">
                  <button
                    type="button"
                    className={cx('full-season-pill')}
                    onClick={() => onFullSeason?.()}
                  >
                    <Icon name="arrow-up-to-line" size={14} />
                    84
                  </button>
                </Tooltip>
              )}
              {menuTrigger(col)}
            </span>
          </th>
        ))}
        {scoringColumns.map((col, index) => (
          <th
            key={col}
            className={cx(
              'col-stat',
              sortable && sortColumn === col && 'sorted',
              index === 0 && hasUtilityColumns && 'group-start',
            )}
          >
            <span className={cx('th-inner')}>
              {sortButton(col, statTooltip(col))}
              {menuTrigger(col)}
            </span>
          </th>
        ))}
        <th
          className={cx(
            'summary-pts-col',
            sortable && 'sortable',
            sortable && sortColumn === 'summary' && 'sorted',
          )}
          onClick={() => sortable && sort('summary')}
        >
          {sortable && (
            <span className={cx('sort-arrow')}>
              {sortIndicator('summary') && <Icon name={sortIndicator('summary')!} size={14} />}
            </span>
          )}
          {/* One text node with its space, as Angular draws it: two are measured apart, and the
              column came out a sub-pixel wider. */}
          {` ${summaryLabel}`}
        </th>
      </tr>
      {scoringType === 'points' && (!readonly || showWeights || editableWeights) && (
        <tr className={cx('weight-row')}>
          <th className={cx('col-rank')}></th>
          <th className={cx('col-name')}>
            <span className={cx('weight-label')}>Stat weights (pts)</span>
          </th>
          {utilityColumns.map((col) => (
            <th key={col} className={cx(`col-${col}`)}></th>
          ))}
          {scoringColumns.map((col, index) => (
            <th
              key={col}
              className={cx(index === 0 && hasUtilityColumns && 'group-start') || undefined}
            >
              {!weightsEditable ? (
                /* The same number in the same place, without the box that says it can be
                   changed. */
                <Tooltip text={lockedBy ? 'Set by ' + lockedBy : null}>
                  <span
                    className={cx('weight-value')}
                    aria-label={'Points per ' + STAT_LABELS[col]}
                  >
                    {statWeights[col]}
                  </span>
                </Tooltip>
              ) : (
                /* A text field, not a number field: the browser would print a weight of 4.5 in
                   the machine's locale, which on a Swedish one is `4,5` beside a table full of
                   points. */
                <WeightInput
                  col={col}
                  weight={statWeights[col]}
                  onWeight={(weight) => setWeight(col, weight)}
                />
              )}
            </th>
          ))}
          <th className={cx('summary-pts-col')}></th>
        </tr>
      )}
    </thead>
  );
}

/** Angular's `statTooltip` pipe: a stat's full name, where its label does not already say it. */
function statTooltip(key: StatKey): string | null {
  const fullName = STAT_FULL_NAMES[key];
  return fullName === STAT_LABELS[key] ? null : fullName;
}

/** One weight under its column, as Angular's `[value]` binding writes it. */
function WeightInput({
  col,
  weight,
  onWeight,
}: {
  readonly col: ScoringStatKey;
  readonly weight: number;
  readonly onWeight: (weight: number) => void;
}) {
  const field = useBoundValue<HTMLInputElement>(weight);
  return (
    <input
      ref={field}
      type="text"
      inputMode="decimal"
      className={cx('weight-input')}
      aria-label={'Points per ' + STAT_LABELS[col]}
      onInput={(event) => {
        // Text that is no number yet stays as typed: a weight set for it would be written over it.
        const typed = typedNumber(event.currentTarget.value);
        if (typed !== null) {
          onWeight(typed);
        }
      }}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        const input = event.currentTarget;
        const stepped = steppedDecimalInput(input.value, event.key, WEIGHT_STEP);
        if (stepped === null) {
          return;
        }
        // The arrow would otherwise jump the caret to the end of the text it just changed.
        event.preventDefault();
        input.value = `${stepped}`;
        onWeight(stepped);
      }}
      // Whatever the field is left holding, it goes back to showing the weight that is stored:
      // text the browser is no longer policing can be left half-typed, or not a number at all.
      onBlur={(event) => {
        event.currentTarget.value = `${weight}`;
      }}
    />
  );
}

interface ColumnMenuProps {
  readonly col: StatKey;
  readonly showFullSeasonButton: boolean;
  readonly onFullSeason?: () => void;
  readonly decimals: number;
  readonly onDecimals: (statKey: DecimalStatKey, decimals: number) => void;
  readonly scaleSettings: Record<UtilityStatKey, ScaleConfig> | null;
  readonly onScaleToggled?: (statKey: UtilityStatKey) => void;
  readonly onScaleStatToggled?: (toggled: {
    utilityKey: UtilityStatKey;
    statKey: ScoringStatKey;
  }) => void;
  readonly allActiveScoringColumns: ReadonlySet<ScoringStatKey>;
  readonly expanded: boolean;
  readonly onToggleScaleList: (utilityKey: UtilityStatKey) => void;
  readonly canRemove: boolean;
  readonly onRemove: () => void;
}

/** A column's own settings, in the popover behind its ⋮: Angular's `#columnMenu` template. */
function ColumnMenu({
  col,
  showFullSeasonButton,
  onFullSeason,
  decimals,
  onDecimals,
  scaleSettings,
  onScaleToggled,
  onScaleStatToggled,
  allActiveScoringColumns,
  expanded,
  onToggleScaleList,
  canRemove,
  onRemove,
}: ColumnMenuProps) {
  const scaleConfig = isUtilityColumn(col) ? scaleSettings?.[col] : undefined;
  const scaleActive = scaleConfig?.scale ?? false;
  const scalableStats = isUtilityColumn(col)
    ? scalableScoringStatsFor(
        col,
        [...allActiveScoringColumns].sort(
          (a, b) => SCORING_STAT_KEYS.indexOf(a) - SCORING_STAT_KEYS.indexOf(b),
        ),
        (statKey) => statInfo.isRateStat(statKey),
      )
    : [];
  const isScaleStatActive = (statKey: ScoringStatKey) =>
    scaleConfig?.scalableStats.has(statKey) ?? false;
  const scaledStatSummary = `${scalableStats.filter(isScaleStatActive).length} of ${scalableStats.length}`;

  return (
    <div className={cx('column-menu')}>
      <p className={cx('menu-title')}>{STAT_FULL_NAMES[col]}</p>

      {showFullSeasonButton && col === 'gp' && (
        <>
          <button type="button" className={cx('menu-item')} onClick={() => onFullSeason?.()}>
            <Icon name="arrow-up-to-line" />
            Set a full 84-game season
          </button>
          <div className={cx('menu-separator')}></div>
        </>
      )}

      {/* Nothing here for sorting or for the stat's weight: clicking the heading already sorts it
          best-first, and the weight has its own input in the row two lines below, visible at the
          same moment this menu is. What is left is what has nowhere else to be. */}

      {isDecimalColumn(col) && (
        <div className={cx('menu-field')}>
          <label htmlFor={'menu-decimals-' + col}>Decimals</label>
          <DecimalsField col={col} decimals={decimals} onDecimals={onDecimals} />
        </div>
      )}

      {isUtilityColumn(col) && scaleSettings && (
        <>
          <div className={cx('menu-separator')}></div>
          <div className={cx('menu-field')}>
            <span className={cx('menu-field-label')}>
              <label id={'menu-scale-' + col}>Auto-scale scoring stats</label>
              <HelpTip
                label="What auto-scaling does"
                text={'Scales the stats below when ' + STAT_LABELS[col] + ' changes'}
              />
            </span>
            <ToggleSwitch
              on={scaleActive}
              ariaLabel={'Auto-scale scoring stats when ' + STAT_LABELS[col] + ' changes'}
              onToggled={() => onScaleToggled?.(col)}
            />
          </div>
          {scaleActive && (
            <>
              <button
                type="button"
                className={cx('menu-item')}
                aria-expanded={expanded}
                onClick={() => onToggleScaleList(col)}
              >
                <Icon name="chart-columns" />
                Stats to scale
                <span className={cx('menu-item-value')}>{scaledStatSummary}</span>
              </button>
              {expanded && (
                <div className={cx('scale-stat-list')}>
                  {scalableStats.map((statKey) => (
                    <label key={statKey} className={cx('scale-stat')}>
                      <BoundCheckbox
                        checked={isScaleStatActive(statKey)}
                        onChange={() => onScaleStatToggled?.({ utilityKey: col, statKey })}
                      />
                      {STAT_LABELS[statKey]}
                    </label>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {canRemove && (
        <>
          <div className={cx('menu-separator')}></div>
          <button type="button" className={cx('menu-item menu-item--danger')} onClick={onRemove}>
            <Icon name="trash" />
            Remove column
          </button>
        </>
      )}
    </div>
  );
}

/**
 * A column's decimals, as Angular's `[value]` binding writes them: set as typed once the box can
 * keep them, held to the range when left by a blur or by the Enter that closes the column menu.
 */
function DecimalsField({
  col,
  decimals,
  onDecimals,
}: {
  readonly col: DecimalStatKey;
  readonly decimals: number;
  readonly onDecimals: (statKey: DecimalStatKey, decimals: number) => void;
}) {
  const field = useBoundValue<HTMLInputElement>(decimals);
  const set = (next: number | null) => {
    // New decimals only: a box left as it was changes no setting.
    if (next !== null && next !== decimals) {
      onDecimals(col, next);
    }
  };
  const leave = (input: HTMLInputElement) => set(settleWholeField(input, DECIMALS_RANGE, decimals));
  return (
    <input
      ref={field}
      id={'menu-decimals-' + col}
      type="number"
      min="0"
      max={MAX_DECIMAL_SETTING}
      step="1"
      onInput={(event) => set(typedWhole(event.currentTarget.value, DECIMALS_RANGE))}
      onBlur={(event) => leave(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          leave(event.currentTarget);
        }
      }}
    />
  );
}

/**
 * A checkbox Angular binds with `[checked]`: the box is the browser's to tick, and the binding
 * writes it only when the value it is bound to changes, as `useBoundValue` does a field's text.
 */
function BoundCheckbox({
  checked,
  onChange,
}: {
  readonly checked: boolean;
  readonly onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (box.current) {
      box.current.checked = checked;
    }
  }, [checked]);
  return <input ref={box} type="checkbox" onChange={onChange} />;
}
