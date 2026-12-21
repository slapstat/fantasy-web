import { PositionChips } from '../../../shared/position-chips/position-chips';
import { useDraftPlayerLookup } from '../player-lookup';
import styles from './player-position-chips.module.css';

export interface PlayerPositionChipsProps {
  readonly playerId: number;
}

/**
 * A player's positions as coloured chips, looked up by id in the draft pool: Angular's
 * `<app-player-position-chips>`. Once the avatar's colour was a player's position in the pick
 * feed and the results; with the avatars hidden while no player has a picture, these chips are
 * what says it in every panel.
 */
export function PlayerPositionChips({ playerId }: PlayerPositionChipsProps) {
  const lookup = useDraftPlayerLookup();
  return (
    <app-player-position-chips className={styles['host']}>
      <PositionChips positions={lookup.positions(playerId)} />
    </app-player-position-chips>
  );
}
