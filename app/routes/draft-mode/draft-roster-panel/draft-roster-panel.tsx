import type { DerivedRoster } from '../../../../src/app/draft-mode/draft-roster';
import { moduleClasses } from '../../../shared/class-names';
import { PlayerAvatar } from '../player-avatar/player-avatar';
import { useDraftPlayerLookup } from '../player-lookup';
import { PlayerPositionChips } from '../player-position-chips/player-position-chips';
import styles from './draft-roster-panel.module.css';

const cx = moduleClasses(styles);

export interface DraftRosterPanelProps {
  readonly roster: DerivedRoster;
  /** The players the user has drafted, including those with no slot left, listed as Extra. */
  readonly draftedCount: number;
  readonly totalSlots: number;
}

/**
 * The user's own team on the board, slot by slot, then the players no slot is left for: Angular's
 * `<app-draft-roster-panel>`.
 */
export function DraftRosterPanel({ roster, draftedCount, totalSlots }: DraftRosterPanelProps) {
  const lookup = useDraftPlayerLookup();
  return (
    <app-draft-roster-panel>
      <section className={cx('roster-panel')}>
        <div className={cx('roster-header')}>
          <h2>Your roster</h2>
          <span className={cx('roster-count')}>
            {draftedCount} / {totalSlots}
          </span>
        </div>
        <div className={cx('roster-grid')}>
          {roster.slots.map((slot) => (
            <div key={slot.id} className={cx('roster-slot', slot.playerId !== null && 'filled')}>
              <span className={cx('slot-chip pos--' + slot.slotKey)}>{slot.label}</span>
              {slot.playerId !== null ? (
                <>
                  <PlayerAvatar playerId={slot.playerId} small />
                  <span className={cx('slot-info')}>
                    <span className={cx('slot-name')}>{lookup.name(slot.playerId)}</span>
                    <span className={cx('slot-sub')}>
                      <PlayerPositionChips playerId={slot.playerId} />
                      <span className={cx('slot-team')}>{lookup.team(slot.playerId)}</span>
                    </span>
                  </span>
                </>
              ) : (
                <span className={cx('slot-empty')}>Empty</span>
              )}
            </div>
          ))}
          {roster.unplaced.map((playerId) => (
            <div key={playerId} className={cx('roster-slot filled')}>
              <span className={cx('slot-chip pos--util')}>Extra</span>
              <PlayerAvatar playerId={playerId} small />
              <span className={cx('slot-info')}>
                <span className={cx('slot-name')}>{lookup.name(playerId)}</span>
                <span className={cx('slot-sub')}>
                  <PlayerPositionChips playerId={playerId} />
                  <span className={cx('slot-team')}>{lookup.team(playerId)}</span>
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>
    </app-draft-roster-panel>
  );
}
