import { moduleClasses } from '../../../shared/class-names';
import { useLinkedState } from '../../../shared/linked-state';
import { useDraftPlayerLookup } from '../player-lookup';
import styles from './player-avatar.module.css';

const cx = moduleClasses(styles);

export interface PlayerAvatarProps {
  readonly playerId: number;
  readonly small?: boolean;
}

/**
 * A player's picture, or his initials where the platform serves none, on his position's colour:
 * Angular's `<app-player-avatar>`, looked up by id in the draft pool. The position, the size and
 * whether the board draws avatars at all are classes on the element itself, as Angular's host
 * binding puts them there.
 */
export function PlayerAvatar({ playerId, small = false }: PlayerAvatarProps) {
  const lookup = useDraftPlayerLookup();
  const headshot = lookup.headshot(playerId);
  // A picture the platform serves can still fail to arrive; fall back to the initials rather
  // than the browser's broken-image icon. Resets when the picture does, since the avatars are
  // recycled as the board scrolls.
  const [failed, setFailed] = useLinkedState<boolean>([headshot], () => false);
  const showImage = !!headshot && !failed;
  // Hidden rather than left out of each panel, so the six places that draw an avatar cannot
  // disagree about whether there are any.
  const avatarClass = cx(
    styles['host'],
    'avatar',
    'pos--' + lookup.primaryPosition(playerId),
    small && 'avatar-sm',
    !lookup.showAvatars && 'avatar--none',
  );

  return (
    <app-player-avatar className={avatarClass}>
      {showImage ? (
        <img alt="" loading="lazy" src={headshot} onError={() => setFailed(true)} />
      ) : (
        lookup.initials(playerId)
      )}
    </app-player-avatar>
  );
}
