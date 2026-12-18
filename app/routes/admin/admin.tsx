import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { relativeTime } from '../../../src/app/pipes/relative-time';
import { forgetConnectReturn } from '../../../src/app/services/yahoo-connect-return-storage';
import { leaveFor } from '../../../src/app/shared/leave-for';
import { yahooRefusalMessage } from '../../http/yahoo-refused';
import { adminGuard } from '../../session/guards';
import { moduleClasses } from '../../shared/class-names';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { YahooMark } from '../../shared/yahoo-mark/yahoo-mark';
import {
  adminCalls,
  type AdminCalls,
  type SyncRunResponse,
  type YahooProbeResponse,
} from './admin-calls';
import styles from './admin.module.css';
import { AdminPremium } from './premium/admin-premium';

const cx = moduleClasses(styles);

/** Angular's `adminGuard`, before the page is drawn (`session/guards.ts`). */
export const clientLoader = adminGuard;

/**
 * What the Yahoo callback said about the connect attempt it just finished, in words rather than
 * a slug. Anything unrecognised falls back to the generic line -- a new slug from the service
 * must not render as a blank banner.
 */
const CONNECT_OUTCOMES: Record<string, string> = {
  declined:
    'Yahoo did not return an authorization code. The consent step was declined or cancelled.',
  invalid_state:
    'The connection link had expired before Yahoo sent you back. Press reconnect and approve it ' +
    'without pausing. The link is good for ten minutes.',
  link_expired:
    "The Yahoo connection wasn't saved. Its link had expired or was already used. Press reconnect.",
  wrong_account:
    "The Yahoo connection wasn't saved. It was started from a different SlapStat account.",
  claim_failed: "Couldn't save the Yahoo connection. Press reconnect to try again.",
  exchange_failed:
    'Yahoo refused to exchange the code for a token. That is Yahoo turning us away, not a ' +
    'mis-click. Check the app registration and its Fantasy Sports permission.',
};

/**
 * Yahoo's own OAuth error code, when it sent one. Worth a sentence of its own: "declined" covers
 * both someone pressing no and Yahoo refusing to let the app ask at all, and those call for
 * completely different responses.
 */
const YAHOO_ERRORS: Record<string, string> = {
  access_denied: 'Yahoo reported that the request was declined.',
  invalid_scope:
    'Yahoo rejected the fspt-r scope outright. This app is no longer allowed to ask for ' +
    'Fantasy Sports data. Retrying will not help.',
  unauthorized_client:
    'Yahoo does not accept this app for this flow. Check the client type and its API ' +
    'permissions. Retrying will not help.',
  invalid_request: 'Yahoo reported a malformed request.',
  unsupported_response_type: 'Yahoo rejected the response type requested by the app.',
  server_error: 'Yahoo reported an error on its side. Retrying may help.',
  temporarily_unavailable: 'Yahoo is temporarily unavailable. Retrying may help.',
};

/** How long the page waits after each answer before it asks for the run history again. */
const SYNC_POLL_MS = 6000;
/** How many times it asks before it gives up waiting for the run a sync started. */
const SYNC_POLL_ATTEMPTS = 20;

/**
 * Read afresh each time the page opens and forgotten when it closes, as Angular's component read
 * them in `ngOnInit`: `gcTime: 0` on each, so coming back draws "Checking" again, not the answer
 * from the last visit.
 */
export const ADMIN_KEYS = {
  connection: ['admin', 'yahoo-connection'],
  runs: ['admin', 'sync-runs'],
  leagues: ['admin', 'yahoo-leagues'],
} as const;

const CONNECTION_FAILED = "Couldn't load the Yahoo connection status.";

/** Set when we have just come back from Yahoo, so the round trip does not end in silence. */
interface ConnectOutcome {
  readonly outcome: 'connected' | 'error';
  readonly message: string;
}

/**
 * A query parameter as this page reads Angular's `queryParams`: a repeated one is a list there,
 * which matches no outcome and reads as its values joined by commas, as this does.
 */
function queryParam(params: URLSearchParams, key: string): string | null {
  const values = params.getAll(key);
  return values.length > 0 ? values.join(',') : null;
}

function connectOutcomeOf(params: URLSearchParams): ConnectOutcome | null {
  const outcome = queryParam(params, 'yahoo');
  if (outcome !== 'connected' && outcome !== 'error') {
    return null;
  }
  const reason = queryParam(params, 'reason');
  const detail = queryParam(params, 'detail');
  const explained = reason ? CONNECT_OUTCOMES[reason] : undefined;
  const fromYahoo = detail ? YAHOO_ERRORS[detail] : undefined;
  const failure =
    explained ?? 'Yahoo did not complete the connection and did not provide a reason.';
  return {
    outcome,
    message:
      outcome === 'connected'
        ? 'Yahoo account connected.'
        : [failure, fromYahoo].filter(Boolean).join(' '),
  };
}

/**
 * When a run finished, or started if it has not: Angular's pure `relativeTime` pipe, which works
 * it out again only when the time it is given changes, not each time the page is drawn.
 */
function RunWhen({ run }: { readonly run: SyncRunResponse }) {
  const when = run.finishedAt ?? run.startedAt;
  const text = useMemo(() => relativeTime(when), [when]);
  return <span className={cx('run-when')}>{text}</span>;
}

/** The wait a sync started, ended by leaving the page. */
interface SyncWait {
  left: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * The admin page: the Yahoo service account, the player sync and the Yahoo access probe, under
 * the Premium members. Angular's `AdminComponent` (`src/app/admin/`).
 */
export function AdminPage({ calls = adminCalls }: { readonly calls?: AdminCalls }) {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  // Read once, as Angular read the route's snapshot: a later query string on the same page
  // changes nothing.
  const [connectOutcome, setConnectOutcome] = useState(() => connectOutcomeOf(searchParams));

  const connection = useQuery({
    queryKey: ADMIN_KEYS.connection,
    queryFn: () => calls.yahooConnection(),
    gcTime: 0,
  });
  const runsQuery = useQuery({
    queryKey: ADMIN_KEYS.runs,
    queryFn: () => calls.syncRuns(8),
    gcTime: 0,
  });
  const leaguesQuery = useQuery({
    queryKey: ADMIN_KEYS.leagues,
    queryFn: () => calls.yahooLeagues(),
    gcTime: 0,
  });

  const connected = connection.isPending ? null : connection.isSuccess && connection.data.connected;
  // A missing run history is not worth surfacing as an error.
  const runs = runsQuery.data ?? [];
  const latestRun = runs[0] ?? null;
  const leagues = leaguesQuery.data?.leagues ?? [];
  const leaguesError = leaguesQuery.isError
    ? yahooRefusalMessage(leaguesQuery.error) ||
      "Yahoo would not list the service account's leagues."
    : null;

  // One line for every failure of the page's own actions, which the next action clears, as
  // Angular's `error` signal: the connection status failing to load writes it too, at the moment
  // it fails (React's adjusting of state while rendering, keyed on React Query's failure count).
  const [error, setError] = useState<string | null>(null);
  const [connectionFailures, setConnectionFailures] = useState(connection.errorUpdateCount);
  if (connection.errorUpdateCount !== connectionFailures) {
    setConnectionFailures(connection.errorUpdateCount);
    setError(CONNECTION_FAILED);
  }

  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // The probe is a diagnostic, so its inputs are deliberately free-form: the whole value is
  // being able to vary one of them at a time and read what Yahoo says back.
  const [probeGameKey, setProbeGameKey] = useState('nhl');
  const [probeSeason, setProbeSeason] = useState('');
  const [probeLeagueKey, setProbeLeagueKey] = useState('');
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<YahooProbeResponse | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);

  // The wait for the run a sync started belongs to the page: leaving it clears the timer, and
  // an answer still on its way, the trigger's or a read's, is written nowhere.
  const syncWait = useRef<SyncWait | null>(null);
  useEffect(
    () => () => {
      const wait = syncWait.current;
      if (wait) {
        wait.left = true;
        clearTimeout(wait.timer);
      }
    },
    [],
  );

  async function connectYahoo() {
    setConnecting(true);
    setError(null);
    // The service account's connect comes back here; a page left over from an abandoned user
    // connect must not take it elsewhere.
    forgetConnectReturn();
    try {
      const response = await calls.connectYahoo();
      leaveFor(response.authorizeUrl, () => setConnecting(false));
    } catch {
      setConnecting(false);
      setError("Couldn't start the Yahoo connection.");
    }
  }

  async function runProbe(target?: string) {
    setProbing(true);
    setProbeResult(null);
    setProbeError(null);
    const season = probeSeason.trim();
    const leagueKey = probeLeagueKey.trim();
    try {
      const result = await calls.probeYahooAccess(
        probeGameKey.trim() || 'nhl',
        season || undefined,
        leagueKey || undefined,
        target,
      );
      setProbing(false);
      setProbeResult(result);
    } catch {
      setProbing(false);
      setProbeError("Couldn't reach the Yahoo probe. This appears to be a problem on our side.");
    }
  }

  /**
   * The floor question: can this account list its own leagues at all? Nothing else is sent,
   * because a refusal here is not about which endpoint was picked — it is about whether any
   * route into the Fantasy API is open to us.
   */
  function runLeaguesProbe() {
    void runProbe('leagues');
  }

  async function runSync() {
    setSyncing(true);
    setSyncMessage(null);
    setError(null);
    const beforeId = latestRun?.id ?? null;
    const wait: SyncWait = { left: false };
    syncWait.current = wait;
    try {
      await calls.triggerSync();
    } catch {
      // Only the trigger can fail here: a failed read of the history is caught below.
      if (!wait.left) {
        setSyncing(false);
        setError("Couldn't start the sync.");
      }
      return;
    }
    if (wait.left) {
      return;
    }
    setSyncMessage('Sync started. Waiting for the result…');
    const found = await newRunAfter(beforeId, wait);
    if (found === null) {
      return;
    }
    setSyncing(false);
    setSyncMessage(
      found ? null : 'Sync is taking longer than expected. Refresh to check the status.',
    );
  }

  /**
   * Reads the run history {@link SYNC_POLL_MS} after each answer, up to
   * {@link SYNC_POLL_ATTEMPTS} times, until a run other than `beforeId` heads it: true when that
   * run is in, false when the attempts ran out, null when the page was left first.
   */
  async function newRunAfter(beforeId: number | null, wait: SyncWait): Promise<boolean | null> {
    for (let attempt = 0; attempt < SYNC_POLL_ATTEMPTS; attempt++) {
      // Leaving the page clears this timer, and the wait ends here, never to resume.
      await new Promise<void>((resolve) => {
        wait.timer = setTimeout(resolve, SYNC_POLL_MS);
      });
      // A failed read spends its attempt and nothing else: the wait goes on, and giving up
      // already tells you to refresh.
      const read = await calls.syncRuns(8).catch(() => null);
      if (wait.left) {
        return null;
      }
      if (read) {
        queryClient.setQueryData(ADMIN_KEYS.runs, read);
        if (read[0] && read[0].id !== beforeId) {
          return true;
        }
      }
    }
    return false;
  }

  return (
    <app-admin>
      <section className={cx('admin')}>
        <header className={cx('admin-header')}>
          <h1>Admin</h1>
        </header>

        {error && (
          <p className={cx('admin-error')} role="alert">
            {error}
          </p>
        )}

        <AdminPremium calls={calls} />

        <article className={cx('admin-card')}>
          <h2>Yahoo service account</h2>
          <p className={cx('admin-card-desc')}>
            Fetches player data. Stays connected until Yahoo revokes access.
          </p>

          <div className={cx('admin-status')}>
            {connected === null && (
              <span className={cx('status', 'status-loading')}>
                <LoadingIndicator variant="inline" label="Checking" />
              </span>
            )}
            {connected === true && <span className={cx('status', 'status-ok')}>● Connected</span>}
            {connected === false && (
              <span className={cx('status', 'status-off')}>● Not connected</span>
            )}
          </div>

          {connectOutcome && (
            <p
              className={cx(
                'connect-outcome',
                connectOutcome.outcome === 'error' && 'admin-error',
                connectOutcome.outcome === 'connected' && 'admin-success',
              )}
              role={connectOutcome.outcome === 'error' ? 'alert' : 'status'}
            >
              {` ${connectOutcome.message} `}
              <button
                type="button"
                className={cx('link-button')}
                onClick={() => setConnectOutcome(null)}
              >
                Dismiss
              </button>
            </p>
          )}

          <div className={cx('admin-actions')}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={connecting}
              onClick={() => void connectYahoo()}
            >
              <YahooMark />
              {` ${connected ? 'Reconnect Yahoo account' : 'Connect Yahoo account'} `}
            </button>
          </div>
        </article>

        <article className={cx('admin-card')}>
          <h2>Player data sync</h2>
          <p className={cx('admin-card-desc')}>
            Rebuilds the player list from Yahoo. Also runs once a day.
          </p>

          {syncMessage && (
            <p className={cx('admin-success')} role="status">
              {syncMessage}
            </p>
          )}

          {latestRun ? (
            <div className={cx('run-latest', latestRun.status !== 'success' && 'run-failed')}>
              <div className={cx('run-headline')}>
                {latestRun.status === 'success' ? (
                  <span className={cx('status', 'status-ok')}>● Last sync OK</span>
                ) : (
                  <span className={cx('status', 'status-off')}>● Last sync failed</span>
                )}
                <RunWhen run={latestRun} />
              </div>
              {latestRun.status === 'success' ? (
                <>
                  <p className={cx('run-counts')}>
                    {latestRun.skaters ?? 0} skaters · {latestRun.goalies ?? 0} goalies
                  </p>
                  <p className={cx('run-diff')}>
                    <span className={cx('diff-added')}>+{latestRun.addedCount} added</span>
                    <span className={cx('diff-removed')}>−{latestRun.removedCount} removed</span>
                    {' since the previous sync '}
                  </p>
                  {(latestRun.added.length > 0 || latestRun.removed.length > 0) && (
                    <details className={cx('run-details')}>
                      <summary>Show changes</summary>
                      {latestRun.added.length > 0 && (
                        <>
                          <p className={cx('diff-added')}>Added</p>
                          <ul>
                            {latestRun.added.map((name) => (
                              <li key={name}>{name}</li>
                            ))}
                          </ul>
                        </>
                      )}
                      {latestRun.removed.length > 0 && (
                        <>
                          <p className={cx('diff-removed')}>Removed</p>
                          <ul>
                            {latestRun.removed.map((name) => (
                              <li key={name}>{name}</li>
                            ))}
                          </ul>
                        </>
                      )}
                    </details>
                  )}
                </>
              ) : (
                latestRun.error && <p className={cx('admin-error')}>{latestRun.error}</p>
              )}
            </div>
          ) : (
            <p className={cx('admin-card-desc', 'run-empty')}>No syncs recorded yet.</p>
          )}

          <div className={cx('admin-actions')}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={syncing}
              onClick={() => void runSync()}
            >
              {syncing ? <LoadingIndicator variant="inline" label="Syncing" /> : 'Run sync now'}
            </button>
          </div>

          {runs.length > 1 && (
            <details className={cx('run-history')}>
              <summary>Recent syncs</summary>
              <ul>
                {runs.map((run) => (
                  <li key={run.id}>
                    <span className={cx(run.status === 'success' ? 'status-ok' : 'status-off')}>
                      ●
                    </span>
                    <RunWhen run={run} />
                    {run.status === 'success' ? (
                      <span className={cx('run-history-diff')}>
                        +{run.addedCount} / −{run.removedCount}
                      </span>
                    ) : (
                      <span className={cx('run-history-diff')}>failed</span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </article>

        <article className={cx('admin-card')}>
          <h2>Yahoo access probe</h2>
          <p className={cx('admin-card-desc')}>
            Asks Yahoo for a game's or league's players. Writes nothing to the cache.
          </p>

          <div className={cx('probe-inputs')}>
            <div className={cx('probe-field')}>
              <label htmlFor="probe-game-key">Game key</label>
              <input
                id="probe-game-key"
                type="text"
                value={probeGameKey}
                onChange={(event) => setProbeGameKey(event.target.value)}
              />
              <span className={cx('probe-hint')}>
                “nhl” uses the current season. A number selects a specific past season.
              </span>
            </div>
            <div className={cx('probe-field')}>
              <label htmlFor="probe-league-key">League key</label>
              <input
                id="probe-league-key"
                type="text"
                placeholder="e.g. 465.l.12345"
                value={probeLeagueKey}
                onChange={(event) => setProbeLeagueKey(event.target.value)}
              />
              <span className={cx('probe-hint')}>
                Asks that league's players instead of the whole game's
              </span>
            </div>
            <div className={cx('probe-field')}>
              <label htmlFor="probe-season">Season</label>
              <input
                id="probe-season"
                type="text"
                placeholder="e.g. 2025"
                value={probeSeason}
                onChange={(event) => setProbeSeason(event.target.value)}
              />
              <span className={cx('probe-hint')}>
                Start year. Leave empty to send no season filter at all
              </span>
            </div>
          </div>

          <div className={cx('admin-actions')}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={probing}
              onClick={() => void runProbe()}
            >
              {probing ? <LoadingIndicator variant="inline" label="Asking Yahoo" /> : 'Run probe'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={probing}
              onClick={runLeaguesProbe}
            >
              Can we list our leagues?
            </button>
          </div>
          <p className={cx('probe-hint')}>
            If Yahoo refuses this, other Fantasy API endpoints likely fail too.
          </p>

          {leagues.length > 0 ? (
            <div className={cx('probe-leagues')}>
              <p className={cx('probe-leagues__title')}>The service account's leagues</p>
              <ul>
                {leagues.map((league) => (
                  <li key={league.leagueKey}>
                    <button
                      type="button"
                      className={cx('link-button')}
                      onClick={() => setProbeLeagueKey(league.leagueKey)}
                    >
                      {league.leagueKey}
                    </button>
                    <span className={cx('probe-leagues__name')}>{league.name}</span>
                    {league.season ? (
                      <span className={cx('probe-hint')}>{league.season}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            leaguesError && (
              <p className={cx('admin-error')} role="status">
                {leaguesError}
              </p>
            )
          )}

          {probeError && (
            <p className={cx('admin-error')} role="alert">
              {probeError}
            </p>
          )}

          {probeResult && (
            <div className={cx('probe-result', !probeResult.ok && 'probe-failed')} role="status">
              {probeResult.ok ? (
                <p>
                  <span className={cx('status', 'status-ok')}>● Yahoo served it</span>
                  {` (${probeResult.players ?? ''} ${probeResult.players === 1 ? 'player' : 'players'} on the first page). `}
                </p>
              ) : (
                <>
                  <p>
                    <span className={cx('status', 'status-off')}>● Refused</span>
                    {probeResult.status ? ` (HTTP ${probeResult.status}) ` : null}
                  </p>
                  {probeResult.error && <p className={cx('probe-message')}>{probeResult.error}</p>}
                </>
              )}
              <p className={cx('probe-path')}>{probeResult.path}</p>
            </div>
          )}
        </article>
      </section>
    </app-admin>
  );
}

/** Angular's `<app-admin>` page. */
export default function Admin() {
  return <AdminPage />;
}
