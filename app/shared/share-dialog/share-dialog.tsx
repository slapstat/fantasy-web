import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ShareLinkResponse } from '../../../src/app/api/models/share-link-response';
import type { SharedPlayer } from '../../../src/app/api/models/shared-player';
import { USERNAME_MAX_LENGTH, USERNAME_PATTERN } from '../../../src/app/models/username';
import { account } from '../../app-services';
import { HttpError, messageForError } from '../../http/http-error';
import { getShare, shareProjection } from '../../projections/projection-api';
import { analytics } from '../../reporting/reporting';
import { moduleClasses } from '../class-names';
import { Dialog } from '../dialog/dialog';
import { Icon } from '../icon/icon';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { openPopovers } from '../popover/open-popovers';
import { notifications } from '../toast/notifications';
import { Tooltip } from '../tooltip/tooltip';
import styles from './share-dialog.module.css';

const cx = moduleClasses(styles);

const COPIED_FEEDBACK_MS = 2000;

export interface ShareDialogProps {
  readonly projectionId: string;
  readonly players: SharedPlayer[];
  readonly onClosed: () => void;
  /** The first publish, which is what tells the editor to keep the link in step from here on. */
  readonly onPublished?: () => void;
}

/**
 * Publishing a projection as a public link: Angular's `<app-share-dialog>`, whose comment says
 * what a share is. Opening the dialog only reads the current state; nothing becomes public until
 * the owner presses the button. An account without a username picks one here first, since a
 * shared page credits it. Escape does not close it, as Angular's does not: its Close button does.
 */
export function ShareDialog({ projectionId, players, onClosed, onPublished }: ShareDialogProps) {
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [shareLoaded, setShareLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [share, setShare] = useState<ShareLinkResponse | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const isLoading = !accountLoaded || !shareLoaded;
  const needsUsername = !username;
  const canPublish = !needsUsername || USERNAME_PATTERN.test(usernameInput.trim());

  // Opened from a projection card's overflow menu, which would otherwise stay open behind this.
  // Angular's constructor does it; this runs before the dialog is first painted.
  useLayoutEffect(() => {
    openPopovers.closeAll();
  }, []);

  // Angular's ngOnInit: the two reads the dialog opens on. Their answers are dropped once it has
  // closed, as nothing is listening to them in Angular's either.
  useEffect(() => {
    let open = true;
    account.load().then(
      (loaded) => {
        if (open) {
          setUsername(loaded.username ?? null);
          setAccountLoaded(true);
        }
      },
      (error: unknown) => {
        if (open) {
          setAccountLoaded(true);
          setErrorMessage(messageForError(error, "Couldn't load your account."));
        }
      },
    );
    getShare(projectionId).then(
      (loaded) => {
        if (open) {
          setShare(loaded);
          setShareLoaded(true);
        }
      },
      (error: unknown) => {
        if (!open) {
          return;
        }
        setShareLoaded(true);
        // A projection that has never been shared has no share to fetch — the normal first-time
        // case, not a failure worth showing.
        if (error instanceof HttpError && error.status === 404) {
          return;
        }
        setErrorMessage(messageForError(error, "Couldn't check the sharing status."));
      },
    );
    return () => {
      open = false;
    };
    // Once, as the dialog opens, for the projection it opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  /** A taken name is the one failure a user can actually do something about, so it says so. */
  const publishError = (error: unknown): string => {
    if (error instanceof HttpError && error.status === 409 && needsUsername) {
      return 'That username is already taken. Choose another.';
    }
    return messageForError(error, "Couldn't share this projection.");
  };

  const publish = () => {
    setIsSaving(true);
    setErrorMessage(null);
    const claimName: Promise<unknown> = needsUsername
      ? account.setUsername(usernameInput.trim())
      : Promise.resolve(null);
    claimName
      .then(() => shareProjection(projectionId, players))
      .then(
        (published) => {
          // The whole point of sharing is the loop back to sign-ups, so both ends of it are
          // measured: this event and shared_projection_viewed on the public page.
          analytics.capture('projection_shared', { players: players.length });
          setUsername(account.snapshot.get().username);
          setShare(published);
          setIsSaving(false);
          onPublished?.();
        },
        (error: unknown) => {
          setIsSaving(false);
          setErrorMessage(publishError(error));
        },
      );
  };

  const copyLink = async () => {
    const url = share?.shareUrl;
    if (!url) {
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      // The check stands in for the copy icon briefly, then gives it back for another copy.
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    } catch {
      // Clipboard access can be denied outright (permissions, an insecure context); the link is
      // on screen and selectable, so say so rather than failing silently.
      notifications.error('Copy failed. Select the link and copy it manually.');
    }
  };

  return (
    <app-share-dialog>
      <Dialog
        labelledBy="share-title"
        backdropClassName={cx('dialog-backdrop')}
        className={cx('dialog-card')}
      >
        <div className={cx('dialog-header')}>
          <h2 id="share-title" className={cx('dialog-title')}>
            Share this projection
          </h2>
          <button
            type="button"
            className={cx('dialog-close')}
            aria-label="Close"
            onClick={onClosed}
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        {isLoading && (
          <p className={cx('dialog-body')}>
            <LoadingIndicator variant="inline" label="Checking" />
          </p>
        )}
        {!isLoading && share && (
          <div className={cx('link-row')}>
            <input
              className={cx('link-input')}
              type="text"
              readOnly
              value={share.shareUrl}
              aria-label="Share link"
            />
            <Tooltip text={copied ? 'Copied' : 'Copy link'}>
              <button
                type="button"
                className={cx('copy-button', copied && 'copied')}
                aria-label={copied ? 'Link copied' : 'Copy link'}
                onClick={() => void copyLink()}
              >
                <Icon name={copied ? 'check' : 'copy'} size={16} />
              </button>
            </Tooltip>
          </div>
        )}
        {!isLoading && !share && (
          <>
            {needsUsername ? (
              <>
                <p className={cx('dialog-body')}>Choose a username before sharing a projection.</p>

                <label className={cx('username-label')} htmlFor="share-username">
                  Pick a username
                </label>
                <input
                  id="share-username"
                  className={cx('username-input')}
                  type="text"
                  autoComplete="username"
                  maxLength={USERNAME_MAX_LENGTH}
                  placeholder="e.g. beerleaguehero"
                  value={usernameInput}
                  onChange={(event) => setUsernameInput(event.target.value)}
                />
              </>
            ) : (
              <p className={cx('username-hint')}>
                Shared by <strong>{username}</strong>. Change your username in your profile.
              </p>
            )}

            <div className={cx('dialog-actions')}>
              <button type="button" className={cx('btn btn-secondary btn-sm')} onClick={onClosed}>
                Cancel
              </button>
              <button
                type="button"
                className={cx('btn btn-primary btn-sm')}
                disabled={isSaving || !canPublish}
                onClick={publish}
              >
                {isSaving ? <LoadingIndicator variant="inline" label="Sharing" /> : 'Create link'}
              </button>
            </div>
          </>
        )}

        {errorMessage && <p className={cx('share-error')}>{errorMessage}</p>}
      </Dialog>
    </app-share-dialog>
  );
}
