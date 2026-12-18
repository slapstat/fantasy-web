import { type SubmitEvent, useState } from 'react';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import { shareTokenFrom } from '../../../src/app/shared/share-import/share-token';
import { HttpError } from '../../http/http-error';
import { followShare } from '../../projections/projection-api';
import { useAlive } from '../alive';
import { moduleClasses } from '../class-names';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { notifications } from '../toast/notifications';
import styles from './share-import.module.css';

const cx = moduleClasses(styles);

export interface ShareImportProps {
  readonly onFollowed: (projection: ProjectionResponse) => void;
}

/**
 * Follows a projection somebody published under a share link, and says what went wrong when it
 * can't: Angular's `<app-share-import>`, whose comment says what a follow is and why the three
 * pages that take share links word it here, once.
 */
export function ShareImport({ onFollowed }: ShareImportProps) {
  const [shareInput, setShareInput] = useState('');
  const [isFollowing, setIsFollowing] = useState(false);
  const [followHint, setFollowHint] = useState<string | null>(null);
  // Whether the hint is a refusal or merely a remark: following a link twice is not a failure.
  const [hintIsNote, setHintIsNote] = useState(false);
  const alive = useAlive();

  const submit = () => {
    const token = shareTokenFrom(shareInput);
    if (!token) {
      setFollowHint("That doesn't look like a SlapStat share link.");
      return;
    }
    setFollowHint(null);
    setHintIsNote(false);
    setIsFollowing(true);
    followShare(token).then(
      (result) => {
        if (!alive.current) {
          return;
        }
        setIsFollowing(false);
        setShareInput('');
        if (result.alreadyFollowed) {
          setHintIsNote(true);
          setFollowHint('You already follow this projection. Here it is.');
        }
        onFollowed(result.projection);
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setIsFollowing(false);
        // The two refusals a pasted link can earn that the user can do something about are said
        // beside the field rather than in a toast, since the field is what they would change.
        if (error instanceof HttpError && error.status === 404) {
          setFollowHint('That share link is no longer active.');
        } else if (error instanceof HttpError && error.status === 400) {
          setFollowHint("That's a link to your own projection.");
        } else {
          notifications.error("Couldn't follow that projection. Please try again.");
        }
      },
    );
  };

  // The form's own submit, stopped before the browser acts on it: without this the press would
  // navigate the page instead of following.
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit();
  };

  return (
    <app-share-import>
      <form className={cx('import')} onSubmit={onSubmit} noValidate>
        <label className={cx('import-label')} htmlFor="share-link">
          Follow a shared projection
        </label>
        <div className={cx('import-controls')}>
          <input
            id="share-link"
            type="text"
            className={cx('import-input')}
            placeholder="e.g. slapstat.com/s/abc123"
            autoComplete="off"
            maxLength={200}
            value={shareInput}
            onChange={(event) => setShareInput(event.target.value)}
          />
          {/* Secondary: the page's own button (Create projection, Start draft) is the one filled
              button on it. */}
          <button
            type="submit"
            className={cx('btn btn-secondary btn-sm')}
            disabled={isFollowing || shareInput.trim().length === 0}
          >
            {isFollowing ? <LoadingIndicator variant="inline" label="Following" /> : 'Follow'}
          </button>
        </div>
        {followHint && (
          <p className={cx('import-hint', hintIsNote && 'import-hint--note')} role="status">
            {followHint}
          </p>
        )}
      </form>
    </app-share-import>
  );
}
