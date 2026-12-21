import { useEffect, useLayoutEffect, useRef } from 'react';
import type { PlatformName } from '../../../src/app/draft-projection/projection-settings-section/league-sync/league-sync-rules';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import { Tooltip } from '../tooltip/tooltip';
import styles from './platform-switch-dialog.module.css';

export type { PlatformName };

const cx = moduleClasses(styles);

export interface PlatformSwitchDialogProps {
  /** The platform the league is synced from. */
  readonly linkedPlatform: PlatformName;
  readonly leagueName: string;
  /** The platform whose tab was opened. */
  readonly targetPlatform: PlatformName;
  readonly onConfirm?: () => void;
  /** The cross, Escape and Cancel: stay on the tab, and keep the league. */
  readonly onCancelled?: () => void;
}

/**
 * Asked when the user opens the other platform's tab while a league is synced: Angular's
 * `<app-platform-switch-dialog>`. The settings can follow only one league, so moving to the other
 * platform lets go of this one. Go on, and the league is disconnected; don't, and the tab stays.
 *
 * Built by hand as Angular's is, rather than on `Dialog`: it is an `alertdialog` with a
 * description, and Escape is heard on the card, not the page. Focus starts on Cancel, inside the
 * card, so Escape goes no further than this question (not on to the import dialog around it,
 * which hears Escape on the page) and Enter cannot disconnect by accident.
 */
export function PlatformSwitchDialog({
  linkedPlatform,
  leagueName,
  targetPlatform,
  onConfirm,
  onCancelled,
}: PlatformSwitchDialogProps) {
  const card = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const latestCancelled = useRef(onCancelled);
  useLayoutEffect(() => {
    latestCancelled.current = onCancelled;
  });

  // Angular's `afterNextRender`: once drawn, the focus moves to Cancel.
  useEffect(() => {
    cancel.current?.focus();
  }, []);

  // Angular's `(keydown.escape)` on the card, a native listener: Escape with no modifier held,
  // stopped there, so neither the page's listeners nor React's (on the document) hear it.
  useEffect(() => {
    const element = card.current;
    if (!element) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey
      ) {
        event.stopPropagation();
        latestCancelled.current?.();
      }
    };
    element.addEventListener('keydown', onKeyDown);
    return () => element.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <app-platform-switch-dialog>
      <div className={cx('dialog-backdrop')}>
        <div
          ref={card}
          className={cx('dialog-card')}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="platform-switch-title"
          aria-describedby="platform-switch-body"
        >
          <div className={cx('dialog-header')}>
            <h2 id="platform-switch-title" className={cx('dialog-title')}>
              Disconnect your {linkedPlatform} league?
            </h2>
            {/* Not a plain dismissal: the cross keeps the league and stays on its tab. */}
            <Tooltip text={'Stay on ' + linkedPlatform}>
              <button
                type="button"
                className={cx('dialog-close')}
                aria-label={'Stay on ' + linkedPlatform}
                onClick={() => onCancelled?.()}
              >
                <Icon name="close" size={20} />
              </button>
            </Tooltip>
          </div>
          <p id="platform-switch-body" className={cx('dialog-body')}>
            Switching to {targetPlatform} disconnects <strong>{leagueName}</strong> on{' '}
            {linkedPlatform}. Its settings stay until you sync a new league.
          </p>
          <div className={cx('dialog-actions')}>
            <button
              ref={cancel}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onCancelled?.()}
            >
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onConfirm?.()}>
              Disconnect and switch
            </button>
          </div>
        </div>
      </div>
    </app-platform-switch-dialog>
  );
}
