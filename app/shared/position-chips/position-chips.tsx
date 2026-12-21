import { moduleClasses } from '../class-names';
import styles from './position-chips.module.css';

const cx = moduleClasses(styles);

export interface PositionChipsProps {
  readonly positions: readonly string[];
  /** Classes the page puts on the element, as Angular's templates put `class` on the host. */
  readonly className?: string;
}

/**
 * Positions as coloured chips, one colour per position (the `pos--*` system in styles.css):
 * Angular's `<app-position-chips>`, the one way the app draws a player's positions, so a centre
 * reads the same colour wherever he appears.
 *
 * Yahoo lists the Util flex among every skater's eligible positions; a chip for it says nothing a
 * C/LW/RW/D chip has not already said, so it is never drawn.
 */
export function PositionChips({ positions, className }: PositionChipsProps) {
  const shown = positions.filter((position) => position.toLowerCase() !== 'util');
  return (
    <app-position-chips className={className ? `${styles['host']} ${className}` : styles['host']}>
      {shown.map((position) => (
        <span key={position} className={cx('pos-chip', 'pos--' + position.toLowerCase())}>
          {position}
        </span>
      ))}
    </app-position-chips>
  );
}
