import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { LeagueSummary } from '../../../src/app/api/models/league-summary';
import type { YahooSync } from '../../../src/app/api/models/yahoo-sync';
import type { YahooSyncResult } from '../../../src/app/draft-projection/projection-settings-section/yahoo-league-sync/yahoo-sync-result';
import { leaveFor } from '../../../src/app/shared/leave-for';
import { environment } from '../../../src/environments/environment';
import { yahooRefusalMessage } from '../../http/yahoo-refused';
import { rememberReturn } from '../../leagues/connect-return';
import {
  startYahooConnect,
  yahooConnection,
  yahooLeagueSettings,
  yahooLeagues,
} from '../../leagues/league-api';
import { leagueChoice } from '../../leagues/league-choice';
import { useAlive } from '../alive';
import { moduleClasses } from '../class-names';
import { routerUrl } from '../link/router-href';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { SyncedLine } from '../synced-line/synced-line';
import { YahooMark } from '../yahoo-mark/yahoo-mark';
import { useLinkedState } from '../linked-state';
import styles from './yahoo-league-sync.module.css';

export type { YahooSyncResult };

const cx = moduleClasses(styles);

export interface YahooLeagueSyncProps {
  readonly lastSync?: YahooSync | null;
  /** The settings are held to that league, so its synced line offers to let go of it. */
  readonly disconnectable?: boolean;
  readonly onSynced?: (result: YahooSyncResult) => void;
  readonly onDisconnected?: () => void;
}

/**
 * Connect a user's own Yahoo account and copy a chosen league's scoring and roster settings into
 * the projection: Angular's `<app-yahoo-league-sync>`, whose comment says what it hands the host
 * and why the dropdown starts on the league last chosen anywhere.
 *
 * As Angular's, its requests are not tied to it: an answer that lands after it has gone still
 * remembers the league it synced (`leagueChoice`), but `onSynced` is not called, as Angular drops
 * an output emitted after its component is destroyed.
 */
export function YahooLeagueSync({
  lastSync = null,
  disconnectable = false,
  onSynced,
  onDisconnected,
}: YahooLeagueSyncProps) {
  /**
   * Manual off-season switch (build-time `YAHOO_SYNC_DISABLED`): between NHL seasons Yahoo has no
   * leagues to sync, so the controls give way to nothing rather than to confusing errors.
   */
  const syncDisabled = environment.yahooSyncDisabled;
  const location = useLocation();
  const alive = useAlive();

  const [connected, setConnected] = useState<boolean | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [leagues, setLeagues] = useState<readonly LeagueSummary[]>([]);
  const [loadingLeagues, setLoadingLeagues] = useState(false);
  const [selectedKey, setSelectedKey] = useLinkedState<string | null>(
    [lastSync],
    () => lastSync?.leagueKey ?? null,
  );
  /**
   * A league is chosen that isn't the one these settings came from, so syncing is the step the
   * user is here for: the button turns primary. A re-sync of the same league stays secondary.
   */
  const syncPending = selectedKey !== null && selectedKey !== lastSync?.leagueKey;
  const syncLabel = lastSync ? 'Re-sync settings' : 'Sync settings';
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsupportedStats, setUnsupportedStats] = useState<readonly string[]>([]);

  // What an answer reads when it lands, as Angular's reads its inputs then.
  const latest = useRef({ lastSync, onSynced });
  useLayoutEffect(() => {
    latest.current = { lastSync, onSynced };
  });

  // Angular's ngOnInit, once: strict mode's second run of the effect asks nothing again.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || syncDisabled) {
      return;
    }
    started.current = true;

    function loadLeagues(): void {
      setLoadingLeagues(true);
      yahooLeagues().then(
        (response) => {
          setLeagues(response.leagues);
          if (!latest.current.lastSync) {
            const remembered = leagueChoice.on('YAHOO')?.leagueId;
            if (response.leagues.some((league) => league.leagueKey === remembered)) {
              setSelectedKey(remembered ?? null);
            } else if (response.leagues.length === 1) {
              setSelectedKey(response.leagues[0].leagueKey);
            }
          }
          setLoadingLeagues(false);
        },
        (failure: unknown) => {
          setLoadingLeagues(false);
          setError(
            yahooRefusalMessage(failure) !== null
              ? 'Yahoo refused access to your leagues.'
              : 'Could not load your Yahoo leagues.',
          );
        },
      );
    }

    yahooConnection().then(
      (status) => {
        setConnected(status.connected);
        if (status.connected) {
          loadLeagues();
        }
      },
      () => setConnected(false),
    );
  }, [syncDisabled, setSelectedKey]);

  function connect(): void {
    setConnecting(true);
    setError(null);
    // Yahoo's consent leaves the app; remember this page, as Angular's router writes it, so the
    // claim on the way back ends here rather than on projections. This sits on several pages.
    rememberReturn(
      routerUrl(new URL(location.pathname + location.search, 'http://router.url'), location.hash),
    );
    startYahooConnect().then(
      (response) => leaveFor(response.authorizeUrl, () => setConnecting(false)),
      () => {
        setConnecting(false);
        setError("Couldn't start the Yahoo connection.");
      },
    );
  }

  function onLeagueChange(value: string): void {
    setSelectedKey(value || null);
    setUnsupportedStats([]);
  }

  function sync(): void {
    const key = selectedKey;
    if (!key) {
      return;
    }
    const league = leagues.find((candidate) => candidate.leagueKey === key);
    setSyncing(true);
    setError(null);
    setUnsupportedStats([]);
    yahooLeagueSettings(key).then(
      (settings) => {
        setSyncing(false);
        const leagueName = league?.name ?? 'your league';
        leagueChoice.choose({ platform: 'YAHOO', leagueId: key, name: leagueName });
        if (alive.current) {
          latest.current.onSynced?.({ settings, leagueName, leagueKey: key });
        }
        setUnsupportedStats(settings.unsupportedStats);
      },
      (failure: unknown) => {
        setSyncing(false);
        setError(
          yahooRefusalMessage(failure) !== null
            ? "Yahoo refused access to this league's settings."
            : 'Could not load the league settings from Yahoo.',
        );
      },
    );
  }

  /** Angular's `@switch (connected())`: checking, the way to connect, or the leagues. */
  function controls(): ReactNode {
    if (connected === null) {
      return (
        <span className={cx('yahoo-sync-status')}>
          <LoadingIndicator variant="inline" label="Checking" />
        </span>
      );
    }
    if (connected === false) {
      return (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={connecting}
          onClick={connect}
        >
          <YahooMark />
          {connecting ? (
            <LoadingIndicator variant="inline" label="Connecting" />
          ) : (
            'Connect Yahoo account'
          )}
        </button>
      );
    }
    if (loadingLeagues) {
      return (
        <span className={cx('yahoo-sync-status')}>
          <LoadingIndicator variant="inline" label="Loading your leagues" />
        </span>
      );
    }
    if (leagues.length === 0) {
      return <span className={cx('yahoo-sync-status')}>No NHL leagues found.</span>;
    }
    return (
      <>
        <select
          className={cx('yahoo-sync-select')}
          aria-label="Yahoo league"
          value={selectedKey ?? ''}
          onChange={(event) => onLeagueChange(event.target.value)}
        >
          <option value="">Select a league…</option>
          {leagues.map((league) => (
            <option key={league.leagueKey} value={league.leagueKey}>
              {league.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={cx(
            'btn btn-sm',
            syncPending && 'btn-primary',
            !syncPending && 'btn-secondary',
          )}
          disabled={!selectedKey || syncing}
          onClick={sync}
        >
          {syncing ? <LoadingIndicator variant="inline" label="Syncing" /> : syncLabel}
        </button>
      </>
    );
  }

  return (
    <app-yahoo-league-sync className={styles['host']}>
      <div className={cx('yahoo-sync')}>
        <span className={cx('yahoo-sync-brand')}>
          <YahooMark size="1.15rem" />
          Sync from your Yahoo league
        </span>

        {/* The link before the controls, as the ESPN card has it: what the settings are held to,
            then the way to sync them again. */}
        {lastSync && (
          <SyncedLine
            leagueName={lastSync.leagueName}
            syncedAt={lastSync.syncedAt}
            disconnectable={disconnectable}
            onDisconnected={() => onDisconnected?.()}
          />
        )}

        {!syncDisabled && <div className={cx('yahoo-sync-controls')}>{controls()}</div>}

        {error && (
          <p className={cx('yahoo-sync-error')} role="alert">
            {error}
          </p>
        )}
        {unsupportedStats.length > 0 && (
          <p className={cx('yahoo-sync-muted')}>Not synced: {unsupportedStats.join(', ')}</p>
        )}
      </div>
    </app-yahoo-league-sync>
  );
}
