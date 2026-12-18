import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { CreateProjectionRequest } from '../../../src/app/api/models/create-projection-request';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { SharedPlayer } from '../../../src/app/api/models/shared-player';
import { RENAME_ON_OPEN } from '../../../src/app/draft-projection/rename-intent';
import { isFollowedBoard, isOwnBoard } from '../../../src/app/models/source-kind';
import {
  clearPendingProjection,
  peekPendingProjection,
} from '../../../src/app/services/pending-projection';
import { freeProjectionName } from '../../../src/app/services/projection-name';
import { loadWithState } from '../../coexistence/load-with-state';
import { HttpError } from '../../http/http-error';
import {
  copyFromShare,
  createProjection,
  deleteProjection,
  getPlayers,
  listEditable,
  loadProjection,
  newestFirst,
  projectionKeys,
} from '../../projections/projection-api';
import { authGuard } from '../../session/guards';
import { useAlive } from '../../shared/alive';
import { moduleClasses } from '../../shared/class-names';
import { deferredModule } from '../../shared/defer';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon } from '../../shared/icon/icon';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { notifications } from '../../shared/toast/notifications';
import type { Route } from './+types/projections';
import { ProjectionCard } from './projection-card';
import styles from './projections.module.css';

const cx = moduleClasses(styles);

/** Angular's `authGuard`, before the page's chunk loads (`session/guards.ts`). */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

/** The share dialog and the ranking, loaded on the first press of Share (`share-parts.tsx`). */
const useShareParts = deferredModule(() => import('./share-parts'));

/** Loads sharing's heavy half now (and for specs). */
export const loadSharing = useShareParts.load;

const NO_PROJECTIONS: readonly ProjectionSummaryResponse[] = [];

/** The two halves of the list: what the user can edit, and what they only follow. */
type ProjectionGroup = 'own' | 'following';

const GROUPS: readonly { readonly group: ProjectionGroup; readonly name: string }[] = [
  { group: 'own', name: 'Your projections' },
  { group: 'following', name: 'Following' },
];

/**
 * The account's projections, as cards (`/projections`): Angular's `ProjectionListComponent`. The
 * user's own work and the boards they follow are two groups, with a control between them once
 * anything is followed. A visitor who edited the landing demo and signed up lands here, and the
 * page saves that work as their projection and opens it.
 */
export default function Projections() {
  const navigate = useNavigate();
  const alive = useAlive();
  // Read afresh on each visit, as the resource Angular's component made was (`gcTime: 0`).
  const projections = useQuery({
    queryKey: projectionKeys.editable,
    queryFn: listEditable,
    gcTime: 0,
  });
  // An Angular resource is loading again while it reloads, and shows the spinner then too.
  const isLoading = projections.isFetching;
  const loadError = !isLoading && projections.isError ? projections.error : null;
  const loaded = projections.data ?? NO_PROJECTIONS;

  // Saves a projection carried over from the landing demo. The loading indicator stays up while
  // it is under way, and once it has landed while the editor loads, so the visitor never sees an
  // empty list flash before reaching the editor.
  const {
    mutate: saveDemo,
    isIdle: demoUnsaved,
    isPending: demoSaving,
    isSuccess: demoSaved,
  } = useMutation({
    mutationFn: (request: CreateProjectionRequest) => createProjection(request),
  });
  // Sharing needs the ranked rows, and ranking needs the projection plus the whole player pool
  // — neither of which this page loads to list projections. Both are fetched on the click, so
  // the list stays as light as it was for everyone who never presses Share.
  const [sharingProjectionId, setSharingProjectionId] = useState<string | null>(null);
  const [sharedPlayers, setSharedPlayers] = useState<SharedPlayer[]>([]);
  const [preparingShareFor, setPreparingShareFor] = useState<string | null>(null);
  const [copyingFollow, setCopyingFollow] = useState<string | null>(null);
  /** What the user pressed, if anything; `group` is what that comes to. */
  const [selectedGroup, setSelectedGroup] = useState<ProjectionGroup | null>(null);
  const redeemAttempted = useRef(false);
  const shareParts = useShareParts.useLoaded();

  const sortedProjections = newestFirst(loaded);
  /**
   * The user's own work: what they made, the copies they took of projections shared with them,
   * and the spreadsheets they uploaded. All of it is theirs to edit, rename and share.
   */
  const ownProjections = sortedProjections.filter(isOwnBoard);
  /** Somebody else's board, mirrored under their name until the user stops following it. */
  const followedProjections = sortedProjections.filter(isFollowedBoard);
  /**
   * The group on screen. Their own work unless they asked for the other, with two exceptions:
   * an account that only follows opens on what it has, and unfollowing the last board takes the
   * control away, so the page cannot be left on a group there is no longer a way out of.
   */
  const openingGroup: ProjectionGroup = ownProjections.length > 0 ? 'own' : 'following';
  const group: ProjectionGroup =
    followedProjections.length === 0 ? 'own' : (selectedGroup ?? openingGroup);
  const shownProjections = group === 'own' ? ownProjections : followedProjections;
  /** Said on the control, so the group not open is honest about what is behind it. */
  const groupCount = (each: ProjectionGroup) =>
    each === 'own' ? ownProjections.length : followedProjections.length;

  // A visitor who edited the landing-page demo and signed up lands here; turn that stashed work
  // into their projection and take them straight to the editor. Once the list is in, since the
  // name it is saved under must be one the list has not taken.
  const listSettled = !isLoading && !loadError && projections.isSuccess;
  // Angular's effect starts the save before the list is first drawn. Here the save starts after
  // it, and TanStack says it is under way a task later still: a stash waiting for its save keeps
  // the spinner up, so the list never shows for a frame on the way to the editor.
  const demoWaiting = listSettled && demoUnsaved && peekPendingProjection() !== null;
  const isSavingDemo = demoWaiting || demoSaving || demoSaved;
  useEffect(() => {
    if (redeemAttempted.current || !listSettled) {
      return;
    }
    const pending = peekPendingProjection();
    if (!pending) {
      return;
    }
    redeemAttempted.current = true;
    // Saved beside whatever the account already holds, under a name none of those has taken —
    // work from the demo is a projection like any other now that a user may keep several.
    // The callbacks are dropped once the page has gone, as Angular's subscription is.
    const name = freeProjectionName(loaded.map((projection) => projection.name));
    saveDemo(
      { name, data: pending },
      {
        onSuccess: (projection) => {
          clearPendingProjection();
          void navigate(`/projections/${encodeURIComponent(projection.id)}`);
        },
        // Keep the stash: reloading retries rather than silently losing their work.
        onError: () => notifications.error("Couldn't save the demo projection. Please try again."),
      },
    );
  }, [listSettled, loaded, navigate, saveDemo]);

  const edit = (id: string) => void navigate(`/projections/${encodeURIComponent(id)}`);

  /**
   * Starts a draft against this board. Every press starts a new one, and nothing is saved until
   * the setup on the draft page is confirmed; the drafts themselves are listed on /draft.
   */
  const draft = (id: string) => void navigate(`/draft/new/board/${encodeURIComponent(id)}`);

  /**
   * Takes a copy of a followed projection and opens it ready to be renamed, exactly as the
   * button in the editor does. It goes through the share token rather than the projection's id,
   * because a copy is of what is published now and a follow may be a moment behind it. The
   * editor is Angular's, so the rename rides to it in the history entry's state
   * (`coexistence/load-with-state.ts`), where Angular's router reads it.
   */
  const createCopy = (projection: ProjectionSummaryResponse) => {
    const origin = projection.origin;
    if (!origin || copyingFollow) {
      return;
    }
    setCopyingFollow(projection.id);
    copyFromShare(origin.shareToken).then(
      (copy) => {
        if (!alive.current) {
          return;
        }
        setCopyingFollow(null);
        loadWithState(`/projections/${encodeURIComponent(copy.id)}`, { [RENAME_ON_OPEN]: true });
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setCopyingFollow(null);
        // The follow goes when the share does, so a 404 means the author has just taken the link
        // down and this row is about to disappear with it.
        const gone = error instanceof HttpError && error.status === 404;
        notifications.error(
          gone
            ? 'That share link is no longer active.'
            : "Couldn't copy this projection. Please try again.",
        );
      },
    );
  };

  const share = (id: string) => {
    setPreparingShareFor(id);
    Promise.all([loadProjection(id), getPlayers(), loadSharing()])
      .then(([projection, players, parts]) => {
        // The load reports its own failure and resolves either way; a module that did not come
        // is a share that cannot open.
        if (!parts) {
          throw new Error('The share dialog did not load.');
        }
        return parts.sharedRows(projection.data, players);
      })
      .then(
        (rows) => {
          if (!alive.current) {
            return;
          }
          setSharedPlayers(rows);
          setPreparingShareFor(null);
          setSharingProjectionId(id);
        },
        () => {
          if (!alive.current) {
            return;
          }
          setPreparingShareFor(null);
          notifications.error("Couldn't open sharing for this projection.");
        },
      );
  };

  const remove = (id: string): Promise<void> =>
    deleteProjection(id)
      .then(() => {
        void projections.refetch();
      })
      .catch(() => notifications.error("Couldn't delete the projection. Please try again."));

  /** What the page shows under its header. */
  let view: 'loading' | 'error' | 'empty' | 'list' = 'list';
  if (isLoading || isSavingDemo) {
    view = 'loading';
  } else if (loadError) {
    view = 'error';
  } else if (loaded.length === 0) {
    view = 'empty';
  }

  return (
    <app-projection-list>
      <div className={cx('projection-list')}>
        <div className={cx('page-header')}>
          <h1>My Projections</h1>
        </div>

        {!isLoading && !isSavingDemo && (
          <div className={cx('create-row')}>
            <button
              type="button"
              className={cx('create-button btn btn-primary')}
              onClick={() => void navigate('/projections/new')}
            >
              <Icon name="plus" />
              Create new projection
            </button>
          </div>
        )}

        {view === 'loading' && <LoadingIndicator />}
        {view === 'error' && (
          <ErrorState
            title="Couldn't load your projections"
            error={loadError}
            onRetry={() => void projections.refetch()}
          />
        )}
        {view === 'empty' && (
          <div className={cx('state')}>
            <Icon name="clipboard-list" size={48} className={cx('state-icon')} />
            <p className={cx('state-title')}>No projections yet</p>
          </div>
        )}
        {view === 'list' && (
          <>
            {/* The same control the create page and the draft picker put over the same two
                groups, so the split is learned once. It is made on who owns the rows rather than
                how they got here, and appears only once something is followed: a choice of one
                is no choice. */}
            {followedProjections.length > 0 && (
              <div className={cx('segmented')} role="group" aria-label="Which projections to show">
                {GROUPS.map((option) => (
                  <button
                    key={option.group}
                    type="button"
                    className={cx('kind')}
                    aria-pressed={group === option.group}
                    onClick={() => setSelectedGroup(option.group)}
                  >
                    <span className={cx('kind-name')}>{option.name}</span>
                    <span className={cx('kind-count')}>{groupCount(option.group)}</span>
                  </button>
                ))}
              </div>
            )}
            {shownProjections.length === 0 ? (
              <p className={cx('group-empty')}>You have no projections of your own yet.</p>
            ) : (
              <ul className={cx('cards')}>
                {shownProjections.map((projection) => (
                  <ProjectionCard
                    key={projection.id}
                    projection={projection}
                    onEdit={() => edit(projection.id)}
                    onDraft={() => draft(projection.id)}
                    isPreparingShare={preparingShareFor === projection.id}
                    onShare={() => share(projection.id)}
                    onCopyRequested={() => createCopy(projection)}
                    onRemove={() => void remove(projection.id)}
                  />
                ))}
              </ul>
            )}
          </>
        )}

        {sharingProjectionId && shareParts && (
          <shareParts.ShareDialog
            projectionId={sharingProjectionId}
            players={sharedPlayers}
            onClosed={() => setSharingProjectionId(null)}
          />
        )}
      </div>
    </app-projection-list>
  );
}
