import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import styles from './drop-chip.module.css';

const cx = moduleClasses(styles);

export interface DropChipProps {
  /** The drop's name. */
  readonly name: string;
  /**
   * Whether the list prices trades as well as pickups: the player picked then goes either way,
   * dropped for a free agent or traded for another team's player, so the chip says neither.
   */
  readonly trading?: boolean;
  /** The words: the roster, to pick another drop. */
  readonly onPickAnother?: () => void;
  /** The cross: nobody is the drop. */
  readonly onCleared?: () => void;
}

/**
 * The drop picked, as one pill on the list's toolbar: whom the lineup column is set against. It
 * is a setting of the list, like the comparison beside it, so it is drawn as one rather than as
 * a band over the list; what his going costs is already in every gain under it and on his chip
 * in the room line. The words take the reader back to the roster to pick another; the cross lets
 * him go. Angular's `DropChipComponent`.
 */
export function DropChip({ name, trading = false, onPickAnother, onCleared }: DropChipProps) {
  return (
    <app-drop-chip className={styles['host']}>
      {/* One pill in two halves, as the comparison's is: the words open the roster, the cross
          lets the drop go. */}
      <span className={cx('drop')}>
        <Tooltip text="Pick another drop">
          <button type="button" className={cx('drop-btn')} onClick={() => onPickAnother?.()}>
            <Icon className={cx('drop-icon')} name="user-minus" size={14} />
            <span className={cx('drop-lead')}>{trading ? 'Swapping out' : 'Dropping'}</span>
            {/* Angular's `&ngsp;`: the one space between the two halves of the sentence. */}{' '}
            <span className={cx('drop-name')}>{name}</span>
          </button>
        </Tooltip>
        <Tooltip text="Clear drop">
          <button
            type="button"
            className={cx('drop-clear')}
            aria-label="Clear drop"
            onClick={() => onCleared?.()}
          >
            <Icon name="close" size={14} />
          </button>
        </Tooltip>
      </span>
    </app-drop-chip>
  );
}
