import {
  SCORING_STAT_KEYS,
  StatKey,
  UTILITY_STAT_KEYS,
  UtilityStatKey,
} from '../../../models/stat-key.model';
import { SortColumn, SortDirection } from '../../../models/projection.model';
import { STAT_FULL_NAMES } from '../../../pipes/stat-names';
import { DecimalStatKey } from '../../projection-settings-section/model';
import {
  MAX_DECIMAL_SETTING,
  takesDecimals,
} from '../../projection-settings-section/model-decimals';
import { WholeRange } from '../../../shared/whole-number-field';

/**
 * What the projection tables' header decides, free of any framework: Angular's
 * `ProjectionsTableHeaderComponent` and React's `ProjectionsTableHeader` both read it.
 */

/** What an arrow key moves a weight by, matching the two decimals a weight is written with. */
export const WEIGHT_STEP = 0.01;

/** The arrow a column heading shows: the sorted column's direction, and nothing on the others. */
export function sortIndicatorFor(
  column: SortColumn,
  sortColumn: SortColumn,
  sortDirection: SortDirection,
): 'arrow-up' | 'arrow-down' | null {
  if (sortColumn !== column) {
    return null;
  }
  return sortDirection === 'asc' ? 'arrow-up' : 'arrow-down';
}

/**
 * The one thing the header cannot say by itself: a utility column takes no weight and adds
 * nothing to the summary. In points mode the empty cells in the weight row hint at it; in
 * Z-Score mode there is no weight row at all, so the role is stated here rather than in
 * permanent chrome the two-column group has no room for.
 *
 * Scaling is only half of that role, and only where there is a projection to scale. On a
 * leaderboard of measured games the same column is a number that already happened, so
 * promising it drives other stats would describe a control the page does not have.
 *
 * Such a surface also has to say what GP is counted over — see `gamesPlayedScope`.
 */
export function utilityTooltipFor(
  statKey: UtilityStatKey,
  scaleSettings: unknown,
  gamesPlayedScope: string | null,
): string {
  const name = STAT_FULL_NAMES[statKey];
  if (!scaleSettings && gamesPlayedScope && statKey === 'gp') {
    return `${name}, games within ${gamesPlayedScope}`;
  }
  return name;
}

export function isUtilityColumn(statKey: StatKey): statKey is UtilityStatKey {
  return (UTILITY_STAT_KEYS as readonly string[]).includes(statKey);
}

export function isDecimalColumn(statKey: StatKey): statKey is DecimalStatKey {
  // Checked against the key list rather than `in decimalSettings`, so this stays a decision
  // about which stats have decimals rather than about the shape of a runtime object.
  const hasSetting = statKey === 'gp' || (SCORING_STAT_KEYS as readonly string[]).includes(statKey);
  return hasSetting && takesDecimals(statKey as DecimalStatKey);
}

/** The decimals a column's field takes: from none to the most a column may show. */
export const DECIMALS_RANGE: WholeRange = { min: 0, max: MAX_DECIMAL_SETTING };
