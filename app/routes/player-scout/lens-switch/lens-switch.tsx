import type { ScoutLens } from '../../../../src/app/player-scout/scout-ranking';
import { moduleClasses } from '../../../shared/class-names';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import styles from './lens-switch.module.css';

const cx = moduleClasses(styles);

export interface LensSwitchProps {
  readonly lens: ScoutLens;
  /** The day compared with, for the Change side's tooltip: "vs 7 Oct". */
  readonly sinceLabel?: string;
  readonly onPicked?: (lens: ScoutLens) => void;
}

/**
 * What every heading of the list sorts by, with a comparison on: each figure, or its change since
 * the chosen day. One switch for the table, where a second control under each heading had been;
 * the table draws the line it sorts by as the figure to read. Angular's `LensSwitchComponent`.
 */
export function LensSwitch({ lens, sinceLabel = '', onPicked }: LensSwitchProps) {
  return (
    <app-lens-switch className={styles['host']} role="group" aria-label="Sort the columns by">
      <span className={cx('lens-label')} aria-hidden="true">
        Sort by
      </span>
      <span className={cx('lens-options')}>
        <Tooltip text="Sort each column by today's projection">
          <button
            type="button"
            className={cx('lens-option', lens === 'value' && 'lens-option--on')}
            aria-pressed={lens === 'value'}
            onClick={() => onPicked?.('value')}
          >
            Projection
          </button>
        </Tooltip>
        <Tooltip text={'Sort each column by its change ' + sinceLabel}>
          <button
            type="button"
            className={cx('lens-option', lens === 'change' && 'lens-option--on')}
            aria-pressed={lens === 'change'}
            onClick={() => onPicked?.('change')}
          >
            Change
          </button>
        </Tooltip>
      </span>
    </app-lens-switch>
  );
}
