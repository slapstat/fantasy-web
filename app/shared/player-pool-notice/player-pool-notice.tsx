import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import { useLinkedState } from '../linked-state';
import styles from './player-pool-notice.module.css';

const cx = moduleClasses(styles);

export interface PlayerPoolNoticeProps {
  /** How many added players the owner has not acknowledged yet. */
  readonly newPlayerCount?: number;
  /** Angular's `[(newPlayersOnly)]`: whether the table is narrowed to those players. */
  readonly newPlayersOnly?: boolean;
  readonly onNewPlayersOnlyChange?: (newPlayersOnly: boolean) => void;
  /** "Got it": the page clears the list, and the save that follows makes it stick. */
  readonly onAcknowledged?: () => void;
}

/**
 * Says how many players a projection gained when it was squared with the player pool: Angular's
 * `<app-player-pool-notice>`, whose comment says why it is said out loud, why players who left
 * are not its business, why it stays until acknowledged, and why it carries the filter to them.
 *
 * Angular's `model` is a value and its `onNewPlayersOnlyChange`: the caller's, until the box is
 * ticked and the notice sets its own and says so, and the caller's again once it gives a new one.
 */
export function PlayerPoolNotice({
  newPlayerCount = 0,
  newPlayersOnly: newPlayersOnlyInput = false,
  onNewPlayersOnlyChange,
  onAcknowledged,
}: PlayerPoolNoticeProps) {
  const [newPlayersOnly, setOwnNewPlayersOnly] = useLinkedState(
    [newPlayersOnlyInput],
    () => newPlayersOnlyInput,
  );
  const show = newPlayerCount > 0;

  function toggleNewPlayersOnly(): void {
    const next = !newPlayersOnly;
    setOwnNewPlayersOnly(next);
    onNewPlayersOnlyChange?.(next);
  }

  return (
    <app-player-pool-notice className={styles['host']}>
      {show ? (
        <aside className={cx('pool-notice')} role="note">
          <span className={cx('pool-notice__icon')}>
            <Icon name="info" />
          </span>
          <div className={cx('pool-notice__body')}>
            <p className={cx('pool-notice__title')}>Player list updated</p>
            <p className={cx('pool-notice__body-text')}>
              {newPlayerCount} {newPlayerCount === 1 ? 'player has' : 'players have'} been added to
              the league since you created this projection.
            </p>
            <p className={cx('pool-notice__footer')}>Your existing projections are unchanged.</p>
            <div className={cx('pool-notice__actions')}>
              <label className={cx('pool-notice__filter')} htmlFor="new-players-only">
                <input
                  id="new-players-only"
                  type="checkbox"
                  checked={newPlayersOnly}
                  onChange={toggleNewPlayersOnly}
                />
                View new players only
              </label>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onAcknowledged?.()}
              >
                Got it
              </button>
            </div>
          </div>
        </aside>
      ) : null}
    </app-player-pool-notice>
  );
}
