import { SKATER_POSITIONS, type SkaterPosition } from '../../../../src/app/models/position.model';
import { moduleClasses } from '../../class-names';
import { Icon } from '../../icon/icon';
import { Tooltip } from '../../tooltip/tooltip';
import styles from './position-menu.module.css';

const cx = moduleClasses(styles);

export interface PositionMenuProps {
  readonly playerName: string;
  readonly positions: ReadonlySet<SkaterPosition>;
  /** Whether these positions are the owner's correction rather than the default ones. */
  readonly overridden?: boolean;
  /** How many players are corrected in all, this one included. */
  readonly overriddenCount?: number;
  /** The new positions, or null to go back to the default ones. */
  readonly onPositionsChanged?: (positions: SkaterPosition[] | null) => void;
  readonly onAllReset?: () => void;
}

/**
 * Corrects which positions one skater is eligible for: Angular's `<app-position-menu>`.
 *
 * The app's positions come from a single platform's player pool, and the platforms disagree about
 * eligibility, so a projection drafted for an ESPN league can be reading Yahoo's answer. This is
 * where the owner overrules it. A player must stay eligible somewhere, so the last remaining
 * position cannot be unticked.
 */
export function PositionMenu({
  playerName,
  positions,
  overridden = false,
  overriddenCount = 0,
  onPositionsChanged,
  onAllReset,
}: PositionMenuProps) {
  /**
   * Putting the whole pool back is offered here because this menu is where someone is standing
   * when they think about positions at all. It is left out when this player is the only one
   * corrected, since the button above it would then do exactly the same thing.
   */
  const canResetAll = overriddenCount - (overridden ? 1 : 0) > 0;
  const onlyPosition = positions.size === 1 ? [...positions][0] : null;

  /** The one remaining position is locked: a skater eligible nowhere would vanish from the board. */
  const isLocked = (position: SkaterPosition) => onlyPosition === position;

  const toggle = (position: SkaterPosition) => {
    if (isLocked(position)) {
      return;
    }
    const next = new Set(positions);
    if (!next.delete(position)) {
      next.add(position);
    }
    onPositionsChanged?.(SKATER_POSITIONS.filter((each) => next.has(each)));
  };

  return (
    <app-position-menu className={styles['host']}>
      <p className={cx('position-menu-title')}>Positions for {playerName}</p>

      <div className={cx('position-list')}>
        {SKATER_POSITIONS.map((position) => (
          <Tooltip
            key={position}
            text={isLocked(position) ? 'A player has to keep at least one position' : null}
          >
            <button
              type="button"
              role="checkbox"
              className={cx('position-row')}
              aria-checked={positions.has(position)}
              aria-disabled={isLocked(position)}
              onClick={() => toggle(position)}
            >
              <span className={cx('position-check')} aria-hidden="true">
                <Icon name="check" size={14} />
              </span>
              <span className={cx('position-key')}>{position}</span>
            </button>
          </Tooltip>
        ))}
      </div>

      {overridden || canResetAll ? (
        <div className={cx('position-menu-footer')}>
          {overridden ? (
            <button
              type="button"
              className={cx('btn btn-secondary btn-sm')}
              onClick={() => onPositionsChanged?.(null)}
            >
              Use default positions
            </button>
          ) : null}
          {canResetAll ? (
            <button
              type="button"
              className={cx('btn btn-secondary btn-sm reset-all')}
              onClick={() => onAllReset?.()}
            >
              Reset every player to default
            </button>
          ) : null}
        </div>
      ) : null}
    </app-position-menu>
  );
}
