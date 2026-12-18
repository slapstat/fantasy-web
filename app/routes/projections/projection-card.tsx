import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import { isFollowedBoard } from '../../../src/app/models/source-kind';
import { relativeTime } from '../../../src/app/pipes/relative-time';
import { moduleClasses } from '../../shared/class-names';
import { Icon, type IconName } from '../../shared/icon/icon';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { Popover } from '../../shared/popover/popover';
import { Tooltip } from '../../shared/tooltip/tooltip';
import styles from './projection-card.module.css';

const cx = moduleClasses(styles);

export interface ProjectionCardProps {
  readonly projection: ProjectionSummaryResponse;
  // Sharing has to fetch and rank before the dialog can open, which is long enough to need saying
  // so on the button.
  readonly isPreparingShare?: boolean;
  readonly onEdit: () => void;
  readonly onCopyRequested: () => void;
  readonly onDraft: () => void;
  readonly onShare: () => void;
  readonly onRemove: () => void;
}

/**
 * One projection in the list, as a card: Angular's `<li app-projection-card>`. Its tile says what
 * the board is (the user's own, a follow, a spreadsheet), the meta line where its numbers came
 * from, and Share and Delete sit behind the kebab rather than as buttons of their own.
 */
export function ProjectionCard({
  projection,
  isPreparingShare = false,
  onEdit,
  onCopyRequested,
  onDraft,
  onShare,
  onRemove,
}: ProjectionCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const confirmPrompt = useRef<HTMLSpanElement>(null);

  const origin = projection.origin ?? null;
  /** A projection that follows somebody's share link, which is the one kind not the user's own. */
  const isFollow = isFollowedBoard(projection);
  /**
   * A spreadsheet the user uploaded. A follow is stored as `imported` too, so `kind` alone would
   * call somebody else's board a spreadsheet; the follow is ruled out first.
   */
  const isFromSpreadsheet = !isFollow && projection.kind === 'imported';
  /** Where the numbers came from, ahead of the updated time on the meta line; nothing for the user's own. */
  let sourceLabel: string | null = null;
  if (origin) {
    sourceLabel = `Following ${origin.authorUsername}`;
  } else if (isFromSpreadsheet) {
    sourceLabel = 'From a spreadsheet';
  }
  /** The tile the create page and the draft picker give the same row. */
  let iconName: IconName = 'table';
  if (isFollow) {
    iconName = 'link';
  } else if (isFromSpreadsheet) {
    iconName = 'spreadsheet';
  }
  /**
   * A follow opens read-only, so the button that opens it says so. "Edit" over a projection the
   * editor will not let them edit is a promise the next screen breaks.
   */
  const openLabel = isFollow ? 'View' : 'Edit';
  /**
   * A followed projection is not the user's to publish: a share credits the account that
   * published it, so re-sharing one would put their name on work that is not theirs. A copy of
   * it is theirs, and shares like any other projection.
   */
  const canShare = !isFollow;
  // Angular's `relativeTime` pipe is pure: worked out as the card is drawn, not on every render.
  const updated = useMemo(() => relativeTime(projection.updatedAt), [projection.updatedAt]);
  const metaLine = (sourceLabel ? sourceLabel + ' · ' : '') + 'Updated ' + updated;

  // Deleting lives in the overflow menu, and choosing it destroys the trigger the menu hangs off,
  // so the confirmation would otherwise appear with focus dropped on the body. The prompt takes
  // focus rather than the "Yes" beside it: the same keypress that picked the menu item must not
  // be able to carry through and confirm.
  useEffect(() => {
    if (confirmingDelete) {
      confirmPrompt.current?.focus();
    }
  }, [confirmingDelete]);

  return (
    <li app-projection-card="" className={styles['host']}>
      <div className={cx('card-head')}>
        {/* The same three tiles the create page and the draft picker give these rows, so a board
            is recognised by its tile wherever it is listed. */}
        <span
          className={cx('card-icon', isFromSpreadsheet && 'card-icon--spreadsheet')}
          aria-hidden="true"
        >
          <Icon name={iconName} size={20} />
        </span>
        <div className={cx('card-main')}>
          <Tooltip text={projection.name}>
            <span className={cx('card-name')}>{projection.name}</span>
          </Tooltip>
          <Tooltip text={metaLine}>
            <span className={cx('card-meta')}>{metaLine}</span>
          </Tooltip>
        </div>
        {!confirmingDelete && (
          <Popover
            trigger={
              <button
                type="button"
                className={cx('card-menu')}
                aria-label={'More actions for ' + projection.name}
              >
                <Icon name="more-vertical" />
              </button>
            }
          >
            <div className={cx('card-menu-panel kebab-menu')}>
              {/* A menu item rather than a third button in the row: the card is a third of the
                  page wide, and a third button would squeeze the two that every projection has. */}
              {isFollow && (
                <button type="button" className="menu-item copy" onClick={onCopyRequested}>
                  <Icon name="copy" />
                  Create a copy
                </button>
              )}
              {canShare && (
                <button
                  type="button"
                  className="menu-item share"
                  disabled={isPreparingShare}
                  onClick={onShare}
                >
                  <Icon name="share" />
                  {isPreparingShare ? (
                    <LoadingIndicator variant="inline" label="Opening" />
                  ) : (
                    'Share'
                  )}
                </button>
              )}
              <button
                type="button"
                className="menu-item menu-item--danger delete"
                onClick={() => setConfirmingDelete(true)}
              >
                <Icon name="trash" />
                Delete
              </button>
            </div>
          </Popover>
        )}
      </div>
      <div className={cx('card-actions')}>
        {confirmingDelete ? (
          <>
            <span ref={confirmPrompt} className={cx('confirm-text')} tabIndex={-1}>
              Delete “{projection.name}”?
            </span>
            <button
              type="button"
              className={cx('btn btn-danger btn-sm delete')}
              onClick={() => {
                setConfirmingDelete(false);
                onRemove();
              }}
            >
              Yes, delete
            </button>
            <button
              type="button"
              className={cx('btn btn-secondary btn-sm cancel')}
              onClick={() => setConfirmingDelete(false)}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" className={cx('btn btn-primary btn-sm edit')} onClick={onEdit}>
              {openLabel}
            </button>
            <button
              type="button"
              className={cx('btn btn-secondary btn-sm draft')}
              onClick={onDraft}
            >
              Draft Mode
            </button>
          </>
        )}
      </div>
    </li>
  );
}
