import { Fragment } from 'react';
import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import { PlayerAvatar } from '../player-avatar/player-avatar';
import { useDraftPlayerLookup } from '../player-lookup';
import { PlayerPositionChips } from '../player-position-chips/player-position-chips';
import styles from './draft-picks-panel.module.css';

const cx = moduleClasses(styles);

export interface DraftPickEntry {
  overall: number;
  teamName: string;
  mine: boolean;
  playerId: number;
}

export interface DraftPickRound {
  round: number;
  picks: DraftPickEntry[];
}

export interface DraftPicksPanelProps {
  readonly pickRounds: readonly DraftPickRound[];
  /** The overall number of the pick being changed, which the row outlines; null for none. */
  readonly editingPick: number | null;
  readonly picksCount: number;
  /** Whether the picks are the league's to make (a followed draft): no pick can be changed. */
  readonly locked?: boolean;
  readonly onStartEdit?: (overall: number) => void;
  readonly onRequestRemove?: (overall: number) => void;
}

/**
 * Every pick made so far, round by round, each with its player and the team that took him, and a
 * way to change or remove it while the board is the user's to edit: Angular's
 * `<app-draft-picks-panel>`.
 */
export function DraftPicksPanel({
  pickRounds,
  editingPick,
  picksCount,
  locked = false,
  onStartEdit,
  onRequestRemove,
}: DraftPicksPanelProps) {
  const lookup = useDraftPlayerLookup();
  return (
    <app-draft-picks-panel>
      <section className={cx('picks-panel')}>
        <h2>
          Draft picks <span className={cx('picks-count')}>{picksCount}</span>
        </h2>
        {pickRounds.length ? (
          <div className={cx('feed-list', !lookup.showAvatars && 'feed-list--no-avatars')}>
            {pickRounds.map((round) => (
              <Fragment key={round.round}>
                <div className={cx('feed-round')}>{`Round ${round.round}`}</div>
                {round.picks.map((entry) => (
                  <div
                    key={entry.overall}
                    className={cx(
                      'feed-row',
                      entry.mine && 'is-mine',
                      editingPick === entry.overall && 'is-editing',
                    )}
                  >
                    <span className={cx('feed-pick')}>{entry.overall}</span>
                    <PlayerAvatar playerId={entry.playerId} small />
                    <span className={cx('feed-player')}>{lookup.name(entry.playerId)}</span>
                    {!locked && (
                      <span className={cx('feed-actions')}>
                        <Tooltip text="Change this pick">
                          <button
                            type="button"
                            className={cx('feed-change')}
                            onClick={() => onStartEdit?.(entry.overall)}
                            aria-label="Change pick"
                          >
                            <Icon name="pencil" size={14} />
                          </button>
                        </Tooltip>
                        <Tooltip text="Remove this pick">
                          <button
                            type="button"
                            className={cx('feed-remove')}
                            onClick={() => onRequestRemove?.(entry.overall)}
                            aria-label="Remove pick"
                          >
                            <Icon name="close" size={14} />
                          </button>
                        </Tooltip>
                      </span>
                    )}
                    <span className={cx('feed-sub')}>
                      <PlayerPositionChips playerId={entry.playerId} />
                      <span className={cx('feed-team')}>{entry.mine ? 'You' : entry.teamName}</span>
                    </span>
                  </div>
                ))}
              </Fragment>
            ))}
          </div>
        ) : (
          <p className={cx('feed-empty')}>No picks yet.</p>
        )}
      </section>
    </app-draft-picks-panel>
  );
}
