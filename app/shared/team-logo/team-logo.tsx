import { useState } from 'react';
import { nhlTeamKey } from '../../../src/app/models/nhl-team';
import { teamLogoUrl } from '../../../src/app/shared/team-logo/team-logo-url';
import { moduleClasses } from '../class-names';
import styles from './team-logo.module.css';

export { NHL_LOGO_BASE, teamLogoUrl } from '../../../src/app/shared/team-logo/team-logo-url';

const cx = moduleClasses(styles);

export interface TeamLogoProps {
  readonly team?: string | null;
  /** What the crest stands for, where the club is not written beside it. */
  readonly alt?: string;
  /** Classes the page puts on the element, as Angular's templates put `class` on the host. */
  readonly className?: string;
}

/**
 * A club's crest: Angular's `<app-team-logo>`, the NHL's own drawing read from its CDN, with the
 * abbreviation in a badge where there is no crest to draw (no club, or a picture that failed to
 * load). Decorative unless told otherwise: where the abbreviation is written beside it, a screen
 * reader would read the club twice; where the crest stands alone, pass `alt`.
 */
export function TeamLogo({ team, alt = '', className }: TeamLogoProps) {
  const key = nhlTeamKey(team) ?? '';
  const src = teamLogoUrl(team);
  // Resets when the club does: these are recycled down a long table, and a row whose crest once
  // failed must not keep showing a badge for the next club it draws.
  const [failure, setFailure] = useState({ src, failed: false });
  let failed = failure.failed;
  if (failure.src !== src) {
    setFailure({ src, failed: false });
    failed = false;
  }
  const showImage = !!src && !failed;

  return (
    <app-team-logo className={className ? `${styles['host']} ${className}` : styles['host']}>
      {showImage ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailure({ src, failed: true })}
        />
      ) : (
        <span className={cx('badge')} aria-hidden={alt ? undefined : 'true'}>
          {key}
        </span>
      )}
    </app-team-logo>
  );
}
