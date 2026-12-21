import { useEffect, useLayoutEffect, useRef } from 'react';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import { openPopovers } from '../popover/open-popovers';
import { Tooltip } from '../tooltip/tooltip';
import styles from './sync-warning-dialog.module.css';

const cx = moduleClasses(styles);

export interface SyncWarningDialogProps {
  readonly leagueName: string;
  /** What loses its league: "this draft". */
  readonly subject?: string;
  /** What the user is changing, as the sentence names it. */
  readonly change: string;
  /** What the cross and Escape do, said on the cross: leave the change unmade. */
  readonly cancelLabel: string;
  readonly confirmLabel: string;
  readonly onConfirm?: () => void;
  /** The cross, Escape and Cancel: leave the change unmade, and keep the league. */
  readonly onCancelled?: () => void;
}

/**
 * Blocking question asked before a change that would take a draft out of its league's draft:
 * Angular's `<app-sync-warning-dialog>`, whose comment says when it is raised and why league
 * settings never raise it. Go on or don't; the wording names the draft and what is about to change.
 *
 * Built by hand as Angular's is, rather than on `Dialog`: it is an `alertdialog` with a
 * description, and Escape is heard on the card, not the page. It moves no focus, as Angular's
 * moves none, so Escape from outside the card is the page's to hear (Draft Mode's page asks its
 * settings whether this question is open, and closes it first).
 */
export function SyncWarningDialog({
  leagueName,
  subject = 'draft',
  change,
  cancelLabel,
  confirmLabel,
  onConfirm,
  onCancelled,
}: SyncWarningDialogProps) {
  const card = useRef<HTMLDivElement>(null);
  const latestCancelled = useRef(onCancelled);
  useLayoutEffect(() => {
    latestCancelled.current = onCancelled;
  });

  // The change that raises this warning may be made inside a menu, and that menu has no reason of
  // its own to close, so it would hang over the dialog it just raised. Angular's constructor clears
  // it; this runs before the dialog is first painted.
  useLayoutEffect(() => {
    openPopovers.closeAll();
  }, []);

  // Angular's `(keydown.escape)` on the card, a native listener: Escape with no modifier held,
  // stopped there. React's own listeners sit on the document (the root `entry.client.tsx`
  // hydrates), and stopping a synthetic event there would not keep the page's listener on the same
  // document from hearing it too: the page's Escape would close the settings behind this as well.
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
    <app-sync-warning-dialog>
      <div className={cx('dialog-backdrop')}>
        <div
          ref={card}
          className={cx('dialog-card')}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="sync-warning-title"
          aria-describedby="sync-warning-body"
        >
          <div className={cx('dialog-header')}>
            <h2 id="sync-warning-title" className={cx('dialog-title')}>
              No longer in sync
            </h2>
            {/* Not a plain dismissal: the cross leaves the change unmade and keeps the league. */}
            <Tooltip text={cancelLabel}>
              <button
                type="button"
                className={cx('dialog-close')}
                aria-label={cancelLabel}
                onClick={() => onCancelled?.()}
              >
                <Icon name="close" size={20} />
              </button>
            </Tooltip>
          </div>
          <p id="sync-warning-body" className={cx('dialog-body')}>
            {`Changing ${change} will disconnect this ${subject} from `}
            <strong>{leagueName}</strong>.
          </p>
          <div className={cx('dialog-actions')}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onCancelled?.()}
            >
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onConfirm?.()}>
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </app-sync-warning-dialog>
  );
}
