import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { environment } from '../../../src/environments/environment';
import { relativeTime } from '../../../src/app/pipes/relative-time';
import { leagueSummaryOf } from '../../../src/app/shared-projection/shared-board-rows';
import { routerHref } from '../../shared/link/router-href';
import { HttpError } from '../../http/http-error';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon } from '../../shared/icon/icon';
import { AppLink } from '../../shared/link/app-link';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { Notice } from '../../shared/notice/notice';
import { PlayerHeadshot } from '../../shared/player-headshot/player-headshot';
import { PlayerPicker } from '../../shared/player-picker/player-picker';
import { PositionFilter } from '../../shared/position-filter/position-filter';
import { TeamFilter } from '../../shared/team-filter/team-filter';
import { Tooltip } from '../../shared/tooltip/tooltip';
import { SharedBoardTable } from './shared-board-table';
import styles from './shared-projection.module.css';
import { useBoardPresses } from './use-board-presses';
import { useSharedBoard } from './use-shared-board';

const cx = moduleClasses(styles);

/**
 * The page behind a share link (`/s/:token`): Angular's `SharedProjectionComponent`. Public and
 * unguarded: it draws the snapshot the owner published and nothing else, the whole board for every
 * reader, signed in or not, in the editor's own rows and header, read-only.
 */
export default function SharedProjection() {
  const params = useParams();
  // Read once, from the address the page was opened at, as Angular read its route's snapshot.
  const [token] = useState(() => params['token'] ?? '');
  const page = useBoardPresses(token);
  const { board: projection, isBusy, pressed } = page;
  const board = useSharedBoard(projection);

  const updatedAt = projection?.updatedAt;
  // Angular's `relativeTime` pipe is pure: worked out as the board is drawn, not on every render.
  const updated = useMemo(() => relativeTime(updatedAt), [updatedAt]);

  // One step back drops rows that sat above the footer, so the page is brought back to it once
  // they are gone; otherwise the reader is left looking at whatever came after a shorter table.
  const tableFooter = useRef<HTMLDivElement>(null);
  const [stepsBack, setStepsBack] = useState(0);
  useLayoutEffect(() => {
    if (stepsBack > 0) {
      tableFooter.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [stepsBack]);

  if (page.isWaiting) {
    return (
      <app-shared-projection className={styles['host']}>
        <LoadingIndicator />
      </app-shared-projection>
    );
  }
  // A dead or withdrawn link is a normal outcome here, not a fault to offer a retry for.
  if (page.boardError instanceof HttpError && page.boardError.status === 404) {
    return (
      <app-shared-projection className={styles['host']}>
        <div className={cx('shared-projection')}>
          <div className={cx('gone-card')}>
            <h1 className={cx('gone-title')}>This link isn't active</h1>
            <AppLink to="/" className={cx('btn btn-primary')}>
              Make your own projection
            </AppLink>
          </div>
        </div>
      </app-shared-projection>
    );
  }
  if (page.boardError) {
    return (
      <app-shared-projection className={styles['host']}>
        <ErrorState
          title="Couldn't load this projection"
          message="Check your connection and try again."
          error={page.boardError}
          onRetry={page.reloadBoard}
        />
      </app-shared-projection>
    );
  }
  if (!projection) {
    return <app-shared-projection className={styles['host']} />;
  }

  const author = projection.authorUsername ?? '';
  // A path relative to the API, carrying a stamp that changes when the picture does.
  const avatar = projection.authorAvatar
    ? `${environment.apiUrl}${projection.authorAvatar}`
    : undefined;
  const boardChangedText = `${author} updated this projection while you were viewing it. Nothing was copied. This is the latest version.`;

  return (
    <app-shared-projection className={styles['host']}>
      <div className={cx('shared-projection')}>
        <header className={cx('shared-header')}>
          <p className={cx('shared-eyebrow')}>Shared projection</p>
          <h1 className={cx('shared-title')}>{projection.name}</h1>
          {/* The author's picture, or their initials where they have none: a board is one person's
              opinion, and the byline is where the page says whose. */}
          <p className={cx('shared-byline')}>
            <PlayerHeadshot className={cx('author-avatar')} src={avatar} name={author} alt="" />
            {/* The stamp on a line of its own: how fresh the board is is its own fact. */}
            <span className={cx('byline-text')}>
              <span>
                By {author} · {leagueSummaryOf(projection)}
              </span>
              <span>
                Updated <time dateTime={projection.updatedAt}>{updated}</time>
              </span>
            </span>
          </p>

          {/* Above the table on purpose: what a visitor does with someone else's projection is take
              a copy of it or follow it. Every button is offered to a visitor without an account
              too, who is taken to the account form when they press one. Follow is set apart from
              the two copy buttons, behind a rule on the same line: a copy and a follow are
              different things to end up with. */}
          <div className={cx('board-offers')}>
            <div className={cx('board-actions')}>
              <Tooltip text="Create an editable copy of this projection">
                <button
                  type="button"
                  className={cx('btn btn-secondary')}
                  disabled={isBusy}
                  onClick={page.copyToMyProjections}
                  data-testid="copy-board"
                >
                  {pressed === 'projection' ? (
                    <LoadingIndicator variant="inline" label="Copying" />
                  ) : (
                    'Create copy'
                  )}
                </button>
              </Tooltip>
              <Tooltip text="Draft using this projection">
                <button
                  type="button"
                  className={cx('btn btn-primary')}
                  disabled={isBusy}
                  onClick={page.draftAgainstThis}
                  data-testid="draft-board"
                >
                  {pressed === 'draft' ? (
                    <LoadingIndicator variant="inline" label="Copying" />
                  ) : (
                    'Draft Mode'
                  )}
                </button>
              </Tooltip>
            </div>
            <div className={cx('board-follow')}>
              {/* Two buttons, not one that changes (the keys): as in Angular, the one pressed goes
                  and takes the focus with it. */}
              {page.isFollowing ? (
                <button
                  key="unfollow"
                  type="button"
                  className={cx('btn btn-secondary follow')}
                  disabled={isBusy}
                  onClick={page.unfollow}
                  data-testid="follow-board"
                >
                  {pressed === 'unfollow' ? (
                    <LoadingIndicator variant="inline" label="Unfollowing" />
                  ) : (
                    <>
                      <Icon name="unfollow" />
                      Unfollow
                    </>
                  )}
                </button>
              ) : (
                <Tooltip key="follow" text="Add this projection to your library">
                  <button
                    type="button"
                    className={cx('btn btn-secondary follow')}
                    disabled={isBusy || page.isCheckingFollow}
                    onClick={page.follow}
                    data-testid="follow-board"
                  >
                    {pressed === 'follow' ? (
                      <LoadingIndicator variant="inline" label="Following" />
                    ) : (
                      // A bell, not a heart: a heart reads as a like, which does nothing, and a
                      // follow brings the reader the author's updates.
                      <>
                        <Icon name="follow" />
                        Follow
                      </>
                    )}
                  </button>
                </Tooltip>
              )}
            </div>
          </div>
          {page.followNote ? (
            <p className={cx('follow-note')} role="status">
              {page.followNote}
            </p>
          ) : null}
          {page.boardChanged && environment.sharedNoticeEnabled ? (
            <Notice tone="warning" showIcon={false} role="status">
              {boardChangedText}
            </Notice>
          ) : null}
          {page.boardChanged && !environment.sharedNoticeEnabled ? (
            <p className={cx('board-changed')} role="status">
              {boardChangedText}
            </p>
          ) : null}
        </header>

        <section className={cx('table-section')}>
          <div className={cx('table-header')}>
            <div className={cx('table-title')}>
              <h2>Player projections</h2>
            </div>
            <div className={cx('table-controls')}>
              <PlayerPicker
                className={cx('search-control')}
                inputId="shared-player-search"
                showLabel={true}
                players={board.pickablePlayers}
                term={board.searchTerm}
                onTermChange={board.setSearchTerm}
                picked={board.pickedPlayerIds}
                onPickedChange={board.setPickedPlayerIds}
              />
              <PositionFilter
                value={board.positionFilter}
                onValueChange={board.setPositionFilter}
              />
              {board.availableTeams.length ? (
                <TeamFilter
                  teams={board.availableTeams}
                  value={board.teamFilter}
                  onValueChange={board.setTeamFilter}
                />
              ) : null}
              {/* Only where the season's rookies are known: a server that cannot say who is one
                  would otherwise offer a filter that narrows the board to nobody. */}
              {board.rookiesAvailable ? (
                <div className={cx('filter-control filter-control--check')}>
                  <label htmlFor="shared-rookies-only">
                    <input
                      id="shared-rookies-only"
                      type="checkbox"
                      checked={board.rookiesOnly}
                      onChange={() => board.setRookiesOnly(!board.rookiesOnly)}
                    />
                    Rookies only
                  </label>
                </div>
              ) : null}
            </div>
          </div>

          <SharedBoardTable {...board.table} />

          {board.matchingCount > 0 ? (
            <div className={cx('table-footer')} ref={tableFooter}>
              <span className={cx('result-count')}>
                {`Showing ${board.table.rows.length} of ${board.matchingCount}`}
              </span>
              {board.hasLess ? (
                <button
                  type="button"
                  className={cx('btn btn-secondary')}
                  onClick={() => {
                    board.showLess();
                    setStepsBack(stepsBack + 1);
                  }}
                >
                  Show less
                </button>
              ) : null}
              {board.hasMore ? (
                <button type="button" className={cx('btn btn-primary')} onClick={board.showMore}>
                  {board.showMoreLabel}
                </button>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* Only for a visitor who cannot act on the board yet. Someone signed in has both offers
            above the table. */}
        {page.isLoggedIn ? null : (
          <section className={cx('cta')}>
            <h2 className={cx('cta-title')}>Make a projection for your own league</h2>
            <div className={cx('cta-actions')}>
              <AppLink
                to={routerHref('/login', { query: { returnUrl: page.returnUrl } })}
                className={cx('btn btn-primary')}
                data-testid="cta-login"
              >
                Sign in
              </AppLink>
              <AppLink
                to={routerHref('/register', { query: { returnUrl: page.returnUrl } })}
                className={cx('btn btn-secondary')}
                data-testid="cta-register"
              >
                Create account
              </AppLink>
            </div>
          </section>
        )}

        <div className={cx('shared-footer')}>
          <p>
            Projection created by {author}. Underlying data ©{' '}
            <a href="https://moneypuck.com" rel="noopener noreferrer" target="_blank">
              MoneyPuck.com
            </a>{' '}
            and the NHL.
          </p>
        </div>
      </div>
    </app-shared-projection>
  );
}
