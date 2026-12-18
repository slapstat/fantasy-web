import { useState } from 'react';
import styles from './player-headshot.module.css';

export { hasHeadshots } from '../../../src/app/shared/player-headshot/has-headshots';

export interface PlayerHeadshotProps {
  readonly src?: string;
  readonly name?: string;
  /**
   * What the picture is called out as, where that is not the name it stands for: an empty string
   * for a picture drawn beside the name itself, which a screen reader would otherwise read twice.
   */
  readonly alt?: string;
  /** Classes the page puts on the element, as Angular's templates put `class` on the host. */
  readonly className?: string;
}

/**
 * A player's picture, or their initials when there isn't one: Angular's `<app-player-headshot>`,
 * whose comment says why the fallback is needed. The element keeps its name, since stylesheets
 * size it from outside (`--headshot-size` and the rest).
 */
export function PlayerHeadshot({ src, name = '', alt, className }: PlayerHeadshotProps) {
  // Resets when the picture does: these components are recycled down a long table, and a row
  // that once failed must not keep showing initials for the next player it draws.
  const [failure, setFailure] = useState({ src, failed: false });
  let failed = failure.failed;
  if (failure.src !== src) {
    setFailure({ src, failed: false });
    failed = false;
  }

  return (
    <app-player-headshot className={className ? `${styles['host']} ${className}` : styles['host']}>
      {src && !failed ? (
        <img
          src={src}
          alt={alt ?? name}
          loading="lazy"
          onError={() => setFailure({ src, failed: true })}
        />
      ) : (
        <span aria-hidden="true">{initialsOf(name)}</span>
      )}
    </app-player-headshot>
  );
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}
