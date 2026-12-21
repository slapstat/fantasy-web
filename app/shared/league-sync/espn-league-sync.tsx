import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  chosenEspnLeagueName,
  ESPN_CARD_TITLES,
  ESPN_READ_BUTTONS,
  type EspnLeaguePurpose,
  type EspnSyncResult,
  espnSyncErrorMessage,
} from '../../../src/app/draft-projection/projection-settings-section/espn-league-sync/espn-league';
import { HttpError } from '../../http/http-error';
import {
  espnCredentialStatus,
  espnLeagueSettings,
  saveEspnCredentials,
} from '../../leagues/league-api';
import { leagueChoice } from '../../leagues/league-choice';
import { useValue } from '../../store';
import { useAlive } from '../alive';
import { useBoundValue } from '../bound-value';
import { moduleClasses } from '../class-names';
import { CookieField } from '../cookie-field/cookie-field';
import { EspnCookieHelp } from '../espn-cookie-help/espn-cookie-help';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { SyncedLine } from '../synced-line/synced-line';
import { useLinkedState } from '../linked-state';
import styles from './espn-league-sync.module.css';

export type { EspnLeaguePurpose, EspnSyncResult };

const cx = moduleClasses(styles);

export interface EspnLeagueSyncProps {
  /** The league this projection was last synced from, so a re-sync isn't retyped from memory. */
  readonly lastLeagueId?: string | null;
  /** When that sync ran — the answer to "are these settings still the league's?". */
  readonly lastSyncedAt?: string | null;
  /** ESPN's name for that league, so the status line names it rather than its id. */
  readonly lastLeagueName?: string | null;
  readonly purpose?: EspnLeaguePurpose;
  /**
   * The settings are held to this league, so its status line offers to let go of it. The host
   * owns the link and says so; the card only puts the button where the link is named.
   */
  readonly disconnectable?: boolean;
  /**
   * Inside a card that already names the league under a Yahoo / ESPN switch, as on Team Power
   * Rankings: no frame of its own and no title, since the pressed ESPN tab already says whose
   * league this is.
   */
  readonly embedded?: boolean;
  readonly onSynced?: (result: EspnSyncResult) => void;
  readonly onDisconnected?: () => void;
}

/**
 * Sync a chosen ESPN league's scoring and roster settings into the projection: Angular's
 * `<app-espn-league-sync>`, whose comment says why the private box starts unticked and ticks
 * itself only on ESPN's refusal, why the stored cookies are never read back, and why Team Power
 * Rankings and the Streamer Planner pick their ESPN league with this same card (`purpose`).
 *
 * As Angular's, its requests are not tied to it: an answer that lands after it has gone still
 * remembers the league ESPN accepted (`leagueChoice`), but `onSynced` is not called, as Angular
 * drops an output emitted after its component is destroyed.
 */
export function EspnLeagueSync({
  lastLeagueId = null,
  lastSyncedAt = null,
  lastLeagueName = null,
  purpose = 'settings',
  disconnectable = false,
  embedded = false,
  onSynced,
  onDisconnected,
}: EspnLeagueSyncProps) {
  const alive = useAlive();
  const chosen = useValue(leagueChoice.league);
  const chosenEspnId = chosen?.platform === 'ESPN' ? chosen.leagueId : undefined;
  // Angular's `lastLeagueId() ?? choice.on('ESPN')?.leagueId ?? ''`: the remembered choice is
  // only read, and only followed, while there is no league synced here.
  const [leagueId, setLeagueId] = useLinkedState<string>(
    lastLeagueId != null ? [lastLeagueId] : [lastLeagueId, chosen],
    () => lastLeagueId ?? chosenEspnId ?? '',
  );
  const [isPrivate, setIsPrivate] = useState(false);
  const [espnS2, setEspnS2] = useState('');
  const [swid, setSwid] = useState('');
  const [hasStoredCredentials, setHasStoredCredentials] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Follow the page's stamp, not the remembered id: a league synced on an earlier visit is still
  // linked (the button says Re-sync), and one disconnected since is not (it says Sync again).
  const [syncedLeagueId, setSyncedLeagueId] = useLinkedState<string | null>(
    lastSyncedAt ? [lastSyncedAt, lastLeagueId] : [lastSyncedAt],
    () => (lastSyncedAt ? lastLeagueId : null),
  );
  const [unsupportedStats, setUnsupportedStats] = useState<readonly string[]>([]);
  /**
   * A league id is entered that isn't the one these settings came from, so syncing is the step
   * the user is here for: the button turns primary. A re-sync of the same league stays secondary.
   */
  const syncPending =
    leagueId.trim() !== '' && leagueId.trim() !== (syncedLeagueId ?? lastLeagueId);
  const title = ESPN_CARD_TITLES[purpose];
  /** The button's words where the league is read rather than imported; null on the import. */
  const readButton = purpose === 'settings' ? null : ESPN_READ_BUTTONS[purpose];
  const buttonLabel = readButton ?? (syncedLeagueId ? 'Re-sync settings' : 'Sync settings');

  const leagueIdField = useBoundValue<HTMLInputElement>(leagueId);

  // What an answer reads when it lands, as Angular's reads its signals then.
  const latest = useRef({ hasStoredCredentials, onSynced });
  useLayoutEffect(() => {
    latest.current = { hasStoredCredentials, onSynced };
  });

  // Angular's ngOnInit, once: strict mode's second run of the effect asks nothing again.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    espnCredentialStatus().then(
      (status) => setHasStoredCredentials(status.hasCredentials),
      // Best-effort: if the status probe fails the saved note just stays hidden (the user can
      // always re-enter the cookies), so there's nothing to surface to the user here.
      () => setHasStoredCredentials(false),
    );
  }, []);

  function sync(): void {
    const id = leagueId.trim();
    if (!id) {
      setError('Enter your ESPN league id.');
      return;
    }
    const s2 = espnS2.trim();
    const swidValue = swid.trim();
    // Empty fields keep the stored pair; a pasted pair replaces it.
    const savingCookies = isPrivate && s2.length > 0 && swidValue.length > 0;

    setError(null);
    setUnsupportedStats([]);
    setSyncing(true);

    const read = savingCookies
      ? saveEspnCredentials({ espnS2: s2, swid: swidValue }).then(() => espnLeagueSettings(id))
      : espnLeagueSettings(id);
    read.then(
      (settings) => {
        setSyncing(false);
        setSyncedLeagueId(id);
        setUnsupportedStats(settings.unsupportedStats);
        if (savingCookies) {
          setHasStoredCredentials(true);
        }
        leagueChoice.choose({
          platform: 'ESPN',
          leagueId: id,
          name: chosenEspnLeagueName(settings.leagueName, id),
        });
        if (alive.current) {
          latest.current.onSynced?.({ settings, leagueId: id, leagueName: settings.leagueName });
        }
      },
      (failure: unknown) => {
        setSyncing(false);
        const hadCredentials = savingCookies || latest.current.hasStoredCredentials;
        const status = failure instanceof HttpError ? failure.status : 0;
        // A 400 means ESPN wants cookies it did not get, or did not like the ones it did. Either
        // way the fix is in the cookie fields, so open them rather than leaving the error pointing
        // at inputs the user would first have to find a checkbox to reveal.
        if (status === 400) {
          setIsPrivate(true);
        }
        setError(espnSyncErrorMessage(status, hadCredentials));
      },
    );
  }

  return (
    <app-espn-league-sync className={styles['host']}>
      <div className={cx('espn-sync', embedded && 'espn-sync--embedded')}>
        {!embedded && (
          <div className={cx('espn-sync-row')}>
            <span className={cx('espn-sync-brand')}>
              <img className={cx('espn-logo')} src="/espn-logo.png" alt="" aria-hidden="true" />
              {title}
            </span>
          </div>
        )}

        {lastSyncedAt && (
          <SyncedLine
            leagueName={lastLeagueName}
            syncedAt={lastSyncedAt}
            disconnectable={disconnectable}
            onDisconnected={() => onDisconnected?.()}
          />
        )}

        <div className={cx('espn-sync-form')}>
          <label className={cx('espn-field', 'espn-field--grow')}>
            <span className={cx('espn-field-label')}>League ID</span>
            <input
              ref={leagueIdField}
              className={cx('espn-input')}
              type="text"
              inputMode="numeric"
              placeholder="e.g. 123456"
              aria-label="ESPN league id"
              onChange={(event) => {
                setLeagueId(event.target.value);
                setError(null);
              }}
            />
          </label>
        </div>

        <label className={cx('espn-private-toggle')}>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={() => setIsPrivate((value) => !value)}
          />
          <span>My league is private</span>
        </label>

        {isPrivate && (
          <div className={cx('espn-cookies')}>
            <label className={cx('espn-field')}>
              <span className={cx('espn-field-label')}>espn_s2</span>
              <CookieField
                className={cx('espn-input')}
                aria-label="espn_s2 cookie"
                value={espnS2}
                onChange={(event) => setEspnS2(event.target.value)}
              />
            </label>
            <label className={cx('espn-field')}>
              <span className={cx('espn-field-label')}>SWID</span>
              <CookieField
                className={cx('espn-input')}
                placeholder="{...}"
                aria-label="SWID cookie"
                value={swid}
                onChange={(event) => setSwid(event.target.value)}
              />
            </label>
            {hasStoredCredentials && (
              <p className={cx('espn-stored-hint')}>
                Your ESPN cookies are saved. Paste new ones to replace them.
              </p>
            )}
            <EspnCookieHelp />
          </div>
        )}

        <div className={cx('espn-sync-row')}>
          <button
            type="button"
            className={cx(
              'btn btn-sm',
              syncPending && 'btn-primary',
              !syncPending && 'btn-secondary',
            )}
            disabled={!leagueId.trim() || syncing}
            onClick={sync}
          >
            {syncing ? (
              <LoadingIndicator variant="inline" label={readButton ? 'Reading' : 'Syncing'} />
            ) : (
              buttonLabel
            )}
          </button>
        </div>

        {error && (
          <p className={cx('espn-sync-error')} role="alert">
            {error}
          </p>
        )}
        {unsupportedStats.length > 0 && (
          <p className={cx('espn-sync-muted')}>
            {readButton ? 'Not counted' : 'Not synced'}: {unsupportedStats.join(', ')}
          </p>
        )}
      </div>
    </app-espn-league-sync>
  );
}
