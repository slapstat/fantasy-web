import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import { relativeTime } from '../../../src/app/pipes/relative-time';
import { environment } from '../../../src/environments/environment';
import { account, entitlements, features } from '../../app-services';
import { listEditable, newestFirst, projectionKeys } from '../../projections/projection-api';
import { authGuard, demoRedemptionGuard } from '../../session/guards';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon } from '../../shared/icon/icon';
import { AppLink } from '../../shared/link/app-link';
import { routerHref } from '../../shared/link/router-href';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { ProjectionImport } from '../../shared/projection-import/projection-import';
import { useValue } from '../../store';
import type { Route } from './+types/home';
import styles from './home.module.css';

const cx = moduleClasses(styles);

/**
 * Angular's `authGuard`, then its `demoRedemptionGuard`, in the order `app.routes.ts` lists them
 * (`session/guards.ts`): a visitor with no session goes to sign in, and one with landing-demo work
 * waiting goes to the projections list, which saves it.
 */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await authGuard(request);
  return demoRedemptionGuard();
}

/**
 * Where a signed-in user starts (`/home`): Angular's `HomeComponent`, whose comment says why the
 * page is the app's features side by side. Only one thing on it depends on the account: a
 * returning user gets the projection they updated last across the top.
 *
 * `?yahoo=connected` and `?yahoo=error`, which the Yahoo connection returns to, are read by
 * nothing here, as in Angular (docs/REACT-MIGRATION.md, "Quirks kept for parity").
 */
export default function Home() {
  const navigate = useNavigate();
  // Read afresh on each visit, as the resource Angular's component made was (`gcTime: 0`).
  const projections = useQuery({
    queryKey: projectionKeys.editable,
    queryFn: listEditable,
    gcTime: 0,
  });
  const username = useValue(account.snapshot).username;
  const aiProjectionServed = useValue(features.snapshot).flags.aiProjection;
  const entitlement = useValue(entitlements.snapshot);
  // Angular's `AiProjectionAccess.locked`: nothing is locked until the plan has been read, and a
  // read that failed counts as read.
  const aiProjectionLocked =
    !entitlement.premium &&
    (entitlement.loadState === 'loaded' || entitlement.loadState === 'error');

  const editable = newestFirst(projections.data ?? []);
  const latest = editable[0] ?? null;
  const projectionCount = editable.length;
  const welcomeBack = username ? `Welcome back, ${username}` : 'Welcome back';

  /** What the page shows: the list's spinner, its failure, or the page itself. */
  let view: 'loading' | 'error' | 'ready' = 'ready';
  if (projections.isFetching) {
    view = 'loading';
  } else if (projections.isError) {
    view = 'error';
  }
  // Angular's `relativeTime` pipe is pure: worked out as the block is drawn, and not again while it
  // shows, however often the page renders.
  const latestUpdatedAt = latest?.updatedAt;
  const latestShown = view === 'ready';
  const latestUpdated = useMemo(
    () => (latestUpdatedAt && latestShown ? relativeTime(latestUpdatedAt) : ''),
    [latestUpdatedAt, latestShown],
  );

  const onImported = (projection: ProjectionResponse) => {
    void navigate(`/projections/${encodeURIComponent(projection.id)}`);
  };

  return (
    <app-home>
      <div className={cx('home')}>
        {/* An Angular resource is loading again while it reloads, and shows the spinner then too. */}
        {view === 'loading' && <LoadingIndicator />}
        {view === 'error' && (
          <ErrorState
            title="Couldn't load your projections"
            error={projections.error}
            onRetry={() => void projections.refetch()}
          />
        )}
        {view === 'ready' && (
          <>
            <div className={cx('page-header')}>
              {latest ? <h1>{welcomeBack}</h1> : <h1>Welcome to SlapStat</h1>}
            </div>

            {latest && (
              <section className={cx('panel resume')} aria-labelledby="resume-heading">
                <div className={cx('resume-main')}>
                  <span id="resume-heading" className={cx('eyebrow')}>
                    Last updated
                  </span>
                  <span className={cx('resume-name')}>{latest.name}</span>
                  <span className={cx('meta')}>
                    {latest.origin && <>Following {latest.origin.authorUsername} · </>}
                    Updated {latestUpdated}
                  </span>
                </div>
                <div className={cx('resume-actions')}>
                  <AppLink
                    className={cx('btn btn-secondary')}
                    to={`/projections/${encodeURIComponent(latest.id)}`}
                  >
                    Edit
                  </AppLink>
                  <AppLink
                    className={cx('btn btn-primary')}
                    to={`/draft/new/board/${encodeURIComponent(latest.id)}`}
                  >
                    Draft Mode
                  </AppLink>
                </div>
              </section>
            )}

            <div className={cx('features')}>
              <section className={cx('panel feature')} aria-labelledby="projections-heading">
                <span className={cx('feature-icon')}>
                  <Icon name="table" size={20} />
                </span>
                <h2 id="projections-heading">Projections</h2>
                <p>
                  Rank every player to your league's scoring settings, set by hand or imported from{' '}
                  {environment.espnLeaguesEnabled ? 'Yahoo or ESPN' : 'Yahoo'}.
                </p>
                <div className={cx('feature-actions')}>
                  <AppLink className={cx('btn btn-primary')} to="/projections/new">
                    <Icon name="plus" />
                    Create projection
                  </AppLink>
                  {projectionCount > 0 && (
                    <AppLink className={cx('btn btn-secondary')} to="/projections">
                      My Projections ({projectionCount})
                    </AppLink>
                  )}
                </div>
              </section>

              <section className={cx('panel feature')} aria-labelledby="draft-heading">
                <span className={cx('feature-icon')}>
                  <Icon name="clipboard-list" size={20} />
                </span>
                <h2 id="draft-heading">Draft Mode</h2>
                <p>
                  Draft with your own projection or a preset, and see how the teams stack up
                  afterwards.
                </p>
                <div className={cx('feature-actions')}>
                  <AppLink className={cx('btn btn-secondary')} to="/draft">
                    Open Draft Mode
                  </AppLink>
                </div>
              </section>

              {aiProjectionServed && (
                <section className={cx('panel feature feature-ai')} aria-labelledby="ai-heading">
                  <span className={cx('feature-icon')}>
                    <Icon name="sparkles" size={20} />
                  </span>
                  <h2 id="ai-heading">AI Projection</h2>
                  {aiProjectionLocked ? (
                    <>
                      <p>Every player projected for the 2026-27 season.</p>
                      <div className={cx('feature-actions')}>
                        <AppLink className={cx('btn btn-gold')} to="/premium">
                          See Premium
                        </AppLink>
                      </div>
                    </>
                  ) : (
                    <>
                      <p>Every player projected for the 2026-27 season.</p>
                      <div className={cx('feature-actions')}>
                        <AppLink
                          className={cx('btn btn-gold')}
                          to={routerHref('/projections/new', { query: { start: 'model' } })}
                        >
                          Create projection
                        </AppLink>
                        <AppLink
                          className={cx('btn btn-on-dark')}
                          to={routerHref('/draft', { query: { start: 'model' } })}
                        >
                          Draft with it
                        </AppLink>
                      </div>
                    </>
                  )}
                </section>
              )}

              {environment.whosHotEnabled && (
                <section className={cx('panel feature')} aria-labelledby="hot-heading">
                  <span className={cx('feature-icon')}>
                    <Icon name="chart-bar" size={20} />
                  </span>
                  <h2 id="hot-heading">Who's Hot</h2>
                  <p>The top performers over a range of games.</p>
                  <div className={cx('feature-actions')}>
                    <AppLink className={cx('btn btn-secondary')} to="/whos-hot">
                      Open Who's Hot
                    </AppLink>
                  </div>
                </section>
              )}
            </div>

            <section className={cx('panel share')} aria-labelledby="share-heading">
              <h2 id="share-heading">Add a projection</h2>
              <ProjectionImport onImported={onImported} />
            </section>
          </>
        )}
      </div>
    </app-home>
  );
}
