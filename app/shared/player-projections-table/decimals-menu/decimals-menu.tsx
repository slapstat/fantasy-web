import type { DecimalStatKey } from '../../../../src/app/draft-projection/projection-settings-section/model';
import {
  MAX_DECIMAL_SETTING,
  takesDecimals,
} from '../../../../src/app/draft-projection/projection-settings-section/model-decimals';
import {
  SCORING_STAT_KEYS,
  type ScoringStatKey,
  type UtilityStatKey,
} from '../../../../src/app/models/stat-key.model';
import { STAT_FULL_NAMES, STAT_LABELS } from '../../../../src/app/pipes/stat-names';
import { StatInfo } from '../../../../src/app/services/stat-info';
import { moduleClasses } from '../../class-names';
import { HelpTip } from '../../help-tip/help-tip';
import styles from './decimals-menu.module.css';

const cx = moduleClasses(styles);

const statInfo = new StatInfo();

/** The places a column can be set to, 0 up to the most there is. */
const CHOICES = Array.from({ length: MAX_DECIMAL_SETTING + 1 }, (_, decimals) => decimals);

export interface DecimalsMenuProps {
  /** On the `<app-decimals-menu>` element: the table draws it as `stats-menu-decimals`. */
  readonly id?: string;
  readonly scoringColumns: ReadonlySet<ScoringStatKey>;
  readonly utilityColumns: ReadonlySet<UtilityStatKey>;
  /** The decimals on screen, which is what a pressed button has to agree with. */
  readonly decimalSettings: Readonly<Record<DecimalStatKey, number>>;
  readonly usingDefaults: boolean;
  readonly onDecimalSettingsChange?: (decimalSettings: Record<DecimalStatKey, number>) => void;
  readonly onResetToDefaults?: () => void;
}

/**
 * Every column's decimals in one place: Angular's `<app-decimals-menu>`, whose comment says why
 * (twelve stats meant twelve menus) and why the row at the top sets the counting stats together
 * and leaves the rate stats alone (SV% is read at three places and GAA at two).
 */
export function DecimalsMenu({
  id,
  scoringColumns,
  utilityColumns,
  decimalSettings,
  usingDefaults,
  onDecimalSettingsChange,
  onResetToDefaults,
}: DecimalsMenuProps) {
  const columns = decimalColumns(scoringColumns, utilityColumns);
  const countingColumns = columns.filter((statKey) => !statInfo.isRateStat(statKey));
  // With no rate stat in the table there is no other kind to tell the counting stats from.
  const bulkLabel = countingColumns.length === columns.length ? 'All stats' : 'All counting stats';
  const showBulkRow = countingColumns.length > 1;
  const sharedCountingDecimals = sharedDecimals(countingColumns, decimalSettings);

  function setDecimals(statKey: DecimalStatKey, decimals: number): void {
    onDecimalSettingsChange?.({ ...decimalSettings, [statKey]: decimals });
  }

  function setCountingDecimals(decimals: number): void {
    const settings = { ...decimalSettings };
    for (const statKey of countingColumns) {
      settings[statKey] = decimals;
    }
    onDecimalSettingsChange?.(settings);
  }

  return (
    <app-decimals-menu id={id} className={styles['host']}>
      {showBulkRow ? (
        <div className={cx('decimals-row', 'decimals-row--bulk')}>
          <span className={cx('decimals-name')} id="decimals-bulk-label">
            {bulkLabel}
          </span>
          <div
            className={cx('decimals-choices')}
            role="group"
            aria-labelledby="decimals-bulk-label"
          >
            {CHOICES.map((decimals) => (
              <button
                key={decimals}
                type="button"
                aria-pressed={sharedCountingDecimals === decimals}
                onClick={() => setCountingDecimals(decimals)}
              >
                {decimals}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className={cx('decimals-list')}>
        {columns.length > 0 ? (
          columns.map((statKey) => {
            const description = descriptionOf(statKey);
            return (
              <div key={statKey} className={cx('decimals-row')}>
                <span className={cx('decimals-name')} id={'decimals-label-' + statKey}>
                  <span className={cx('decimals-key')}>{STAT_LABELS[statKey]}</span>
                  {description ? (
                    <HelpTip text={description} label={'What ' + STAT_LABELS[statKey] + ' means'} />
                  ) : null}
                </span>
                <div
                  className={cx('decimals-choices')}
                  role="group"
                  aria-labelledby={'decimals-label-' + statKey}
                >
                  {CHOICES.map((decimals) => (
                    <button
                      key={decimals}
                      type="button"
                      aria-pressed={decimalSettings[statKey] === decimals}
                      onClick={() => setDecimals(statKey, decimals)}
                    >
                      {decimals}
                    </button>
                  ))}
                </div>
              </div>
            );
          })
        ) : (
          <p className={cx('decimals-empty')}>No stats with decimals in this projection.</p>
        )}
      </div>

      <div className={cx('decimals-footer')}>
        <button
          type="button"
          className={cx('decimals-reset')}
          disabled={usingDefaults}
          onClick={() => onResetToDefaults?.()}
        >
          Reset to defaults
        </button>
      </div>
    </app-decimals-menu>
  );
}

/** In the order the table draws them: games played, then the scoring stats. */
function decimalColumns(
  scoringColumns: ReadonlySet<ScoringStatKey>,
  utilityColumns: ReadonlySet<UtilityStatKey>,
): DecimalStatKey[] {
  const scoring = SCORING_STAT_KEYS.filter((statKey) => scoringColumns.has(statKey));
  const all: DecimalStatKey[] = utilityColumns.has('gp') ? ['gp', ...scoring] : scoring;
  return all.filter(takesDecimals);
}

/** What the counting stats share, or null when they differ and no button is the pressed one. */
function sharedDecimals(
  countingColumns: readonly DecimalStatKey[],
  settings: Readonly<Record<DecimalStatKey, number>>,
): number | null {
  const inUse = new Set(countingColumns.map((statKey) => settings[statKey]));
  return inUse.size === 1 ? [...inUse][0] : null;
}

/** The full name behind the abbreviation's info icon, unless the column is already headed by it. */
function descriptionOf(statKey: DecimalStatKey): string | null {
  const fullName = STAT_FULL_NAMES[statKey];
  return fullName === STAT_LABELS[statKey] ? null : fullName;
}
