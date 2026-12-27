import { useQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { SHARED_BOARD } from '../../../src/app/auth/auth-reason';
import { RENAME_ON_OPEN } from '../../../src/app/draft-projection/rename-intent';
import type { SharedAction } from '../../../src/app/shared-projection/pending-press';
import { routerHref } from '../../shared/link/router-href';
import { session } from '../../app-services';
import { HttpError } from '../../http/http-error';
import {
  copyFromShare,
  deleteProjection,
  followShare,
  listAll,
  loadShared,
} from '../../projections/projection-api';
import { analytics } from '../../reporting/reporting';
import { useAlive } from '../../shared/alive';
import { useHeldError } from '../../shared/held-error';
import { useLinkedState } from '../../shared/linked-state';
import { notifications } from '../../shared/toast/notifications';
import { useValue } from '../../store';
import { pendingPresses } from './pending-presses';

/**
 * The board behind a share link and the three things a reader can press on it: the half of
 * Angular's `SharedProjectionComponent` that talks to the server, under the same names.
 */
export function useBoardPresses(token: string) {
  const navigate = useNavigate();
  const alive = useAlive();
  const isLoggedIn = useValue(session.snapshot).loggedIn;

  /**
   * A press made before signing up, picked back up on the way in. Read while rendering, so the
   * first frame already waits for it, and taken once the page is on screen (below). Still signed
   * out means the trip to the account form did not end in one: the press is spent and the board
   * is drawn with its buttons on it.
   */
  const [resumed] = useState(() =>
    session.snapshot.get().loggedIn ? pendingPresses.peek(token) : null,
  );

  /** Which button is waiting on the server, so only that one says so. */
  const [pressed, setPressed] = useState<SharedAction | 'unfollow' | null>(resumed?.action ?? null);

  /**
   * A copy picked back up on the way in is under way, so the page is about to leave for the
   * editor. The board is neither shown nor read meanwhile: it would flash up for the second or two
   * the copy takes. A follow stays on this page, so the board is wanted.
   */
  const [resumingPress, setResumingPress] = useState(
    resumed !== null && resumed.action !== 'follow',
  );

  /**
   * Why a press on Follow did nothing (the reader's own board, a link taken down), kept beside the
   * button because it stays true. One that worked is confirmed in a toast instead.
   */
  const [followNote, setFollowNote] = useState<string | null>(null);

  /**
   * The last press was refused because the author changed the board after this page read it. The
   * board is read again by then, so the note says why nothing was copied.
   */
  const [boardChanged, setBoardChanged] = useState(false);

  // The whole board, read once per visit as Angular's resource did (`gcTime: 0`), and only if the
  // page stays. The board already read is held while it is read again.
  const boardKey = ['shared-projection', token];
  const boardQuery = useQuery({
    queryKey: boardKey,
    queryFn: () => loadShared(token),
    enabled: !resumingPress,
    gcTime: 0,
  });
  const board = boardQuery.data;
  const boardError = useHeldError(boardQuery, boardKey);
  // Nothing while a read is in flight, as an Angular resource's `reload()`.
  const reloadBoard = () => void boardQuery.refetch({ cancelRefetch: false });

  /**
   * The reader's follow of this link, if they hold one. Only asked for a reader who is signed in:
   * nobody else can hold a follow. A follow is the one row that carries the link it came from
   * (`origin`), and the server keeps one per reader and link, so the first match is the one.
   */
  const followLookup = useQuery({
    queryKey: ['projections', 'follow-of', token],
    queryFn: async () =>
      (await listAll()).find((projection) => projection.origin?.shareToken === token)?.id ?? null,
    enabled: isLoggedIn,
    gcTime: 0,
  });

  /**
   * The id of the follow, which is what Unfollow deletes: found by the lookup, then kept by the
   * presses on this page. A lookup that lands after a press has already followed never undoes it.
   * One that fails leaves Follow, which is still right to press (the server hands back the follow
   * already held), so it is not surfaced on top of a board the reader came to read.
   */
  const [followId, setFollowId] = useLinkedState<string | null>(
    [followLookup.data],
    (previous) => followLookup.data ?? previous?.value ?? null,
  );

  /** Back to this page once they have signed in: the board is what they came for. */
  const returnUrl = `/s/${token}`;

  /**
   * A copy or a follow has to live in an account, so someone without one is taken straight to the
   * form that makes one. The press is written down first, so it happens when they land back here.
   */
  const toAccountForm = () =>
    void navigate(routerHref('/register', { query: { returnUrl, reason: SHARED_BOARD } }));

  const press = (button: SharedAction | 'unfollow') => {
    setPressed(button);
    setBoardChanged(false);
    setFollowNote(null);
  };

  const sendFollow = () => {
    followShare(token).then(
      (result) => {
        if (!alive.current) {
          return;
        }
        setPressed(null);
        setFollowId(result.projection.id);
        // A toast, not a line under the button: the button now saying Unfollow is what stays true.
        notifications.success(
          result.alreadyFollowed
            ? 'You already follow this projection.'
            : 'Added to My Projections.',
        );
        if (!result.alreadyFollowed) {
          analytics.capture('shared_projection_followed');
        }
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setPressed(null);
        // Their own board: the author opened their own link, and there is nothing to follow.
        if (error instanceof HttpError && error.status === 400) {
          setFollowNote('This is your own projection.');
          return;
        }
        if (error instanceof HttpError && error.status === 404) {
          setFollowNote('This share link is no longer active.');
          return;
        }
        notifications.error("Couldn't follow this projection. Please try again.");
      },
    );
  };

  /**
   * Follows the board instead of copying it. No stamp is sent with it: a copy is refused when the
   * author has moved the board since this page read it, but a follow shows whatever the author
   * last published from here on.
   */
  const follow = () => {
    if (!isLoggedIn) {
      pendingPresses.remember(token, 'follow');
      toAccountForm();
      return;
    }
    press('follow');
    sendFollow();
  };

  /**
   * Takes the follow back off the reader's projections. Nothing the reader made goes with it, so
   * there is no confirmation, and Follow is right there to undo it.
   */
  const unfollow = () => {
    if (followId === null) {
      return;
    }
    const unfollowed = () => {
      setPressed(null);
      setFollowId(null);
      notifications.success('Removed from My Projections.');
      analytics.capture('shared_projection_unfollowed');
    };
    press('unfollow');
    deleteProjection(followId).then(
      () => {
        if (alive.current) {
          unfollowed();
        }
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        // Already gone: removed from My Projections in another tab, or the author took the link
        // down, which takes its follows with it. Either way it is no longer followed.
        if (error instanceof HttpError && error.status === 404) {
          unfollowed();
          return;
        }
        setPressed(null);
        notifications.error("Couldn't unfollow this projection. Please try again.");
      },
    );
  };

  /** @param boardRead whether this page has read the board, and so has one to read again. */
  const sendCopy = (
    destination: Exclude<SharedAction, 'follow'>,
    seenUpdatedAt: string | undefined,
    boardRead: boolean,
  ) => {
    copyFromShare(token, seenUpdatedAt).then(
      (projection) => {
        if (!alive.current) {
          return;
        }
        analytics.capture('shared_projection_imported', { destination });
        if (destination === 'draft') {
          void navigate(`/draft/new/board/${projection.id}`);
          return;
        }
        // Opened with its rename waiting: the name the server chose names the projection it came
        // from, and not the one the reader is about to build.
        void navigate(`/projections/${projection.id}`, { state: { [RENAME_ON_OPEN]: true } });
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setPressed(null);
        // After a resumed copy the board was never read: letting go of the press starts its one
        // read, which is the latest already.
        setResumingPress(false);
        if (error instanceof HttpError && error.status === 412) {
          setBoardChanged(true);
          if (boardRead) {
            reloadBoard();
          }
          return;
        }
        notifications.error("Couldn't copy this projection. Please try again.");
      },
    );
  };

  /**
   * The copy behind both buttons; only where it lands differs. The press carries the stamp of the
   * board on screen, and one its author has changed since is refused (412), then read again.
   */
  const copyThen = (destination: Exclude<SharedAction, 'follow'>) => {
    if (!isLoggedIn) {
      pendingPresses.remember(token, destination, board?.updatedAt);
      toAccountForm();
      return;
    }
    press(destination);
    sendCopy(destination, board?.updatedAt, true);
  };

  // The press picked back up is spent and sent once, in strict mode's second mount too.
  const taken = useRef(false);
  const resume = useEffectEvent(() => {
    if (taken.current) {
      return;
    }
    taken.current = true;
    pendingPresses.take(token);
    if (resumed?.action === 'follow') {
      sendFollow();
    } else if (resumed) {
      sendCopy(resumed.action, resumed.seenUpdatedAt, false);
    }
  });
  useLayoutEffect(() => resume(), []);

  // The other half of the sharing loop: projection_shared is captured when a link is made, this
  // when someone actually opens one.
  const viewCounted = useRef(false);
  const boardShown = board !== undefined;
  useEffect(() => {
    if (boardShown && !viewCounted.current) {
      viewCounted.current = true;
      analytics.capture('shared_projection_viewed');
    }
  }, [boardShown]);

  return {
    isLoggedIn,
    returnUrl,
    board,
    boardError,
    /** Only before there is a board to show, or while a copy picked back up is made. */
    isWaiting: resumingPress || (boardQuery.isFetching && board === undefined),
    reloadBoard,
    pressed,
    isBusy: pressed !== null,
    isFollowing: followId !== null,
    /** The follow state is still being read, so the button cannot yet say which it is. */
    isCheckingFollow: followLookup.isFetching,
    followNote,
    boardChanged,
    follow,
    unfollow,
    /** Takes a copy of the published projection and opens it for editing. */
    copyToMyProjections: () => copyThen('projection'),
    /** Takes a copy and goes straight to drafting against it. */
    draftAgainstThis: () => copyThen('draft'),
  };
}
