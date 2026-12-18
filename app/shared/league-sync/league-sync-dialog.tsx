import { type ReactNode, useLayoutEffect } from 'react';
import { moduleClasses } from '../class-names';
import { Dialog } from '../dialog/dialog';
import { Icon } from '../icon/icon';
import { openPopovers } from '../popover/open-popovers';
import styles from './league-sync-dialog.module.css';

const cx = moduleClasses(styles);

export interface LeagueSyncDialogProps {
  /** The cross, or Escape anywhere on the page. */
  readonly onClosed?: () => void;
  /** The import itself (`LeagueSync`), as Angular's `<ng-content />`. */
  readonly children?: ReactNode;
}

/**
 * Importing a league, in a dialog of its own: Angular's `<app-league-sync-dialog>`. It overwrites
 * the scoring type, the active columns and the roster slots, so it gets a focused dialog rather
 * than an inline panel, where those consequences would sit under the table being read. Escape
 * closes it, unless the platform switch's question inside it hears Escape first.
 */
export function LeagueSyncDialog({ onClosed, children }: LeagueSyncDialogProps) {
  // The League setup menu opens this ("Re-sync, change or disconnect") and has no reason of its
  // own to close, so it would hang over the dialog. Angular's constructor clears it; this runs
  // before the dialog is first painted.
  useLayoutEffect(() => {
    openPopovers.closeAll();
  }, []);

  return (
    <app-league-sync-dialog>
      <Dialog
        labelledBy="league-sync-title"
        backdropClassName={cx('dialog-backdrop')}
        className={cx('dialog-card')}
        onEscape={() => onClosed?.()}
      >
        <div className={cx('dialog-header')}>
          <h2 id="league-sync-title" className={cx('dialog-title')}>
            Import league settings
          </h2>
          <button
            type="button"
            className={cx('dialog-close')}
            aria-label="Close"
            onClick={() => onClosed?.()}
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        {/* No "Done": a clean sync closes this itself, and the cross is what leaves without one. */}
        {children}
      </Dialog>
    </app-league-sync-dialog>
  );
}
