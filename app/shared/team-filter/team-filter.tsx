import { useBoundSelectValue } from '../bound-select-value';
import { moduleClasses } from '../class-names';
import styles from './team-filter.module.css';

const cx = moduleClasses(styles);

export interface TeamFilterProps {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly teams: readonly string[];
}

/**
 * The club a table is narrowed to: Angular's `<app-team-filter>`. Its label is for screen readers
 * only, since the first option already says what it narrows. The select is drawn as Angular's is
 * (`useBoundSelectValue`): a filter drawn afresh while a club is picked shows "All teams".
 */
export function TeamFilter({ value, onValueChange, teams }: TeamFilterProps) {
  const select = useBoundSelectValue(value);
  return (
    <app-team-filter>
      <div className={cx('filter-control')}>
        <label htmlFor="team-filter">Team</label>
        <select
          ref={select}
          id="team-filter"
          onChange={(event) => onValueChange(event.target.value)}
        >
          <option value="ALL">All teams</option>
          {teams.map((team) => (
            <option key={team} value={team}>
              {team}
            </option>
          ))}
        </select>
      </div>
    </app-team-filter>
  );
}
