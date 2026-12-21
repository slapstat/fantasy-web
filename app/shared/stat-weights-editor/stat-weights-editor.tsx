import type { FocusEvent, KeyboardEvent } from 'react';
import {
  SCORING_STAT_KEYS,
  SKATER_SCORING_STAT_KEYS,
  type ScoringStatKey,
  type StatKey,
} from '../../../src/app/models/stat-key.model';
import { STAT_FULL_NAMES, STAT_LABELS } from '../../../src/app/pipes/stat-names';
import { steppedDecimalInput, typedNumber } from '../../../src/app/shared/decimal-input';
import { useBoundValue } from '../bound-value';
import { moduleClasses } from '../class-names';
import { useLinkedState } from '../linked-state';
import { Tooltip } from '../tooltip/tooltip';
import styles from './stat-weights-editor.module.css';

const cx = moduleClasses(styles);

/** The same step the editor's weight row takes on an arrow key. */
const WEIGHT_STEP = 0.01;

const SKATER_KEYS: ReadonlySet<ScoringStatKey> = new Set(SKATER_SCORING_STAT_KEYS);

interface WeightGroup {
  readonly id: string;
  readonly heading: string;
  readonly columns: readonly ScoringStatKey[];
}

export interface StatWeightsEditorProps {
  readonly statWeights: Record<ScoringStatKey, number>;
  readonly onStatWeightsChange?: (statWeights: Record<ScoringStatKey, number>) => void;
  readonly activeScoringColumns: ReadonlySet<ScoringStatKey>;
  /** The league the weights were imported from, which holds them; null while they are the user's. */
  readonly lockedBy?: string | null;
  /** Goalies beside the skaters rather than under them, wherever the editor is given the width. */
  readonly sideBySide?: boolean;
}

/**
 * A points league's points per stat, set without a table to stand them under: Angular's
 * `<app-stat-weights-editor>`, whose comment says where it is used and why the stats run in the
 * table's order, skaters and goalies under headings of their own. Angular's two-way
 * `statWeights` is the value and `onStatWeightsChange`: the caller's weights, until the editor
 * sets its own and says so.
 */
export function StatWeightsEditor({
  statWeights: statWeightsInput,
  onStatWeightsChange,
  activeScoringColumns,
  lockedBy = null,
  sideBySide = false,
}: StatWeightsEditorProps) {
  const [statWeights, setOwnStatWeights] = useLinkedState(
    [statWeightsInput],
    () => statWeightsInput,
  );

  const columns = SCORING_STAT_KEYS.filter((key) => activeScoringColumns.has(key));

  /**
   * The stats that count, split by who earns them; a group with nothing in it is left out. Time
   * on ice is one weight scored for both, and is asked for once, among the skaters.
   */
  const groups: WeightGroup[] = [
    {
      id: 'weights-skaters',
      heading: 'Skaters',
      columns: columns.filter((key) => SKATER_KEYS.has(key)),
    },
    {
      id: 'weights-goalies',
      heading: 'Goalies',
      columns: columns.filter((key) => !SKATER_KEYS.has(key)),
    },
  ].filter((group) => group.columns.length > 0);

  function setWeight(statKey: ScoringStatKey, weight: number): void {
    const next = { ...statWeights, [statKey]: weight };
    setOwnStatWeights(next);
    onStatWeightsChange?.(next);
  }

  return (
    <app-stat-weights-editor className={cx(styles['host'], sideBySide && 'side-by-side')}>
      {columns.length === 0 ? (
        <p className={cx('weights-empty')}>No stats count yet. Pick them under Stats.</p>
      ) : (
        <div className={cx('weight-groups')}>
          {groups.map((group) => (
            <section key={group.id} className={cx('weight-group')}>
              <h4 className={cx('weight-group-heading')} id={group.id}>
                {group.heading}
              </h4>
              <ul className={cx('weights')} aria-labelledby={group.id}>
                {group.columns.map((col) => (
                  <li key={col} className={cx('weight')}>
                    <Tooltip text={statTooltip(col)}>
                      <label className={cx('weight-name')} htmlFor={'weight-' + col}>
                        {STAT_LABELS[col]}
                      </label>
                    </Tooltip>
                    {/* A text field, not a number field: see decimal-input.ts. */}
                    <WeightField
                      col={col}
                      weight={statWeights[col]}
                      disabled={lockedBy !== null}
                      onWeight={(weight) => setWeight(col, weight)}
                      onBlur={(field) => {
                        // A field left half-typed goes back to the weight that is stored, as the
                        // weight row's do.
                        field.value = `${statWeights[col]}`;
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </app-stat-weights-editor>
  );
}

/** Angular's `statTooltip` pipe: a stat's full name, where its label does not already say it. */
function statTooltip(key: StatKey): string | null {
  const fullName = STAT_FULL_NAMES[key];
  return fullName === STAT_LABELS[key] ? null : fullName;
}

/** One stat's weight, as Angular's `[value]` binding writes it: only when the weight changes. */
function WeightField({
  col,
  weight,
  disabled,
  onWeight,
  onBlur,
}: {
  readonly col: ScoringStatKey;
  readonly weight: number;
  readonly disabled: boolean;
  readonly onWeight: (weight: number) => void;
  readonly onBlur: (field: HTMLInputElement) => void;
}) {
  const field = useBoundValue<HTMLInputElement>(weight);
  return (
    <input
      ref={field}
      type="text"
      inputMode="decimal"
      className={cx('weight-input')}
      id={'weight-' + col}
      disabled={disabled}
      aria-label={'Points per ' + STAT_LABELS[col]}
      // A weight is replaced more often than it is amended, so the field arrives selected.
      onFocus={(event: FocusEvent<HTMLInputElement>) => event.currentTarget.select()}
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
      onBlur={(event) => onBlur(event.currentTarget)}
    />
  );
}
