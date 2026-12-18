import type { PositionFilter as PositionFilterValue } from '../../../src/app/models/projection.model';
import type { PositionFilterOption } from '../../../src/app/draft-projection/player-projections-table/position-filter/model';
import { useBoundSelectValue } from '../bound-select-value';
import { moduleClasses } from '../class-names';
import styles from './position-filter.module.css';

const cx = moduleClasses(styles);

const OPTIONS: readonly PositionFilterOption[] = [
  { value: 'ALL', label: 'All players' },
  { value: 'SKATER', label: 'Forwards/Defensemen' },
  { value: 'LW', label: 'LW' },
  { value: 'C', label: 'C' },
  { value: 'RW', label: 'RW' },
  { value: 'D', label: 'D' },
  { value: 'G', label: 'G' },
];

export interface PositionFilterProps {
  readonly value: PositionFilterValue;
  readonly onValueChange: (value: PositionFilterValue) => void;
}

/**
 * The position a table is narrowed to: Angular's `<app-position-filter>`. Its label is for
 * screen readers only, since the first option already says what it narrows. The select is drawn
 * as Angular's is (`useBoundSelectValue`): a filter drawn afresh shows its first option.
 */
export function PositionFilter({ value, onValueChange }: PositionFilterProps) {
  const select = useBoundSelectValue(value);
  return (
    <app-position-filter>
      <div className={cx('filter-control')}>
        <label htmlFor="position-filter">Position</label>
        <select
          ref={select}
          id="position-filter"
          onChange={(event) => onValueChange(event.target.value as PositionFilterValue)}
        >
          {OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </app-position-filter>
  );
}
