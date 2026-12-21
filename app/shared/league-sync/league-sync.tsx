import { useState } from 'react';
import type { YahooSync } from '../../../src/app/api/models/yahoo-sync';
import {
  type DisconnectCause,
  linkedLeagueNameOf,
  linkedPlatformOf,
  offeredPlatforms,
  openingProvider,
  PLATFORM_NAMES,
  type Provider,
  type SyncAvailability,
  syncHint,
} from '../../../src/app/draft-projection/projection-settings-section/league-sync/league-sync-rules';
import { environment } from '../../../src/environments/environment';
import { leagueChoice } from '../../leagues/league-choice';
import { moduleClasses } from '../class-names';
import type { Platform } from '../platform-tabs/platform-tabs';
import { PlatformTabs } from '../platform-tabs/platform-tabs';
import { SyncedLine } from '../synced-line/synced-line';
import { EspnLeagueSync, type EspnSyncResult } from './espn-league-sync';
import { useLinkedState } from '../linked-state';
import { PlatformSwitchDialog } from './platform-switch-dialog';
import { YahooLeagueSync, type YahooSyncResult } from './yahoo-league-sync';
import styles from './league-sync.module.css';

export type { DisconnectCause, EspnSyncResult, YahooSyncResult };

const cx = moduleClasses(styles);

export interface LeagueSyncProps {
  readonly lastSync?: YahooSync | null;
  /** The ESPN league this projection last synced from, for the ESPN panel to start from. */
  readonly lastEspnLeagueId?: string | null;
  readonly lastEspnSyncedAt?: string | null;
  readonly lastEspnLeagueName?: string | null;
  /**
   * Open on Yahoo whatever else would decide: the dialog is back from a Yahoo connect it started,
   * and the leagues that connect was for are what the user came back to pick from.
   */
  readonly openOnYahoo?: boolean;
  readonly onYahooSynced?: (result: YahooSyncResult) => void;
  readonly onEspnSynced?: (result: EspnSyncResult) => void;
  /** The user let go of the league: the settings stay as they are and become theirs to change. */
  readonly onDisconnected?: (cause: DisconnectCause) => void;
}

/**
 * The per-platform league imports behind an optional platform picker: Angular's
 * `<app-league-sync>`, whose comment says why no platform is pre-selected with a choice to make
 * (unless a league was chosen on one somewhere), why a platform whose sync is off has no tab, and
 * how a linked league is let go of: Disconnect on the line that names it, or the other platform's
 * tab, which asks first. The rules themselves are `league-sync-rules.ts`, which both apps read.
 *
 * A host passes `lastSync` as a value it keeps (state, not an object made afresh each render), as
 * Angular's signal hands the same object on until it changes: a new object starts the Yahoo card's
 * choice of league again, as a changed input does Angular's.
 */
export function LeagueSync({
  lastSync = null,
  lastEspnLeagueId = null,
  lastEspnSyncedAt = null,
  lastEspnLeagueName = null,
  openOnYahoo = false,
  onYahooSynced,
  onEspnSynced,
  onDisconnected,
}: LeagueSyncProps) {
  const available: SyncAvailability = {
    yahoo: !environment.yahooSyncDisabled,
    espn: environment.espnLeaguesEnabled,
  };
  const anyAvailable = available.yahoo || available.espn;
  const platforms = offeredPlatforms(available);
  const hint = syncHint(available);
  const linkedPlatform = linkedPlatformOf(lastSync, lastEspnSyncedAt);
  const linkedLeagueName = linkedLeagueNameOf(
    linkedPlatform,
    lastSync,
    lastEspnLeagueName,
    lastEspnLeagueId,
  );

  // Already synced from somewhere? Open on that platform (`openingProvider` says the rest).
  // Letting go of a league moves no tab, though: the user stays where they are, which after a
  // confirmed switch is the platform they switched to.
  const [provider, setProvider] = useLinkedState<Provider>(
    [linkedPlatform, openOnYahoo],
    (previous) =>
      previous?.deps[0] && !linkedPlatform
        ? previous.value
        : openingProvider(
            linkedPlatform,
            openOnYahoo,
            available,
            () => leagueChoice.league.get()?.platform,
          ),
  );

  /**
   * The linked league, while its platform has no tab here (Yahoo between seasons): no panel
   * names it then, so a line of its own does, with the way out beside it.
   */
  const linkedOffTab =
    linkedPlatform && !platforms.includes(linkedPlatform) ? linkedLeagueName : null;

  /** The other platform's tab, clicked while a league is synced: the question is open. */
  const [pendingTarget, setPendingTarget] = useState<Platform | null>(null);
  const pendingSwitch =
    pendingTarget && linkedPlatform && linkedLeagueName
      ? {
          target: pendingTarget,
          targetPlatform: PLATFORM_NAMES[pendingTarget],
          linkedPlatform: PLATFORM_NAMES[linkedPlatform],
          leagueName: linkedLeagueName,
        }
      : null;

  /**
   * A tab clicked. The settings follow one league at a time, so the other platform's tab is where
   * the synced one would be replaced: ask first rather than let the league go quietly.
   */
  function choose(target: Platform): void {
    if (linkedPlatform && target !== linkedPlatform && target !== provider) {
      setPendingTarget(target);
      return;
    }
    setProvider(target);
  }

  function switchAndDisconnect(target: Platform): void {
    setPendingTarget(null);
    setProvider(target);
    onDisconnected?.('platform-switch');
  }

  return (
    <app-league-sync className={styles['host']}>
      {anyAvailable ? (
        <>
          <p className={cx('league-sync-hint')}>{hint}</p>
          <PlatformTabs
            label="Fantasy platform to import from"
            platforms={platforms}
            selected={provider}
            onSelectedChange={choose}
          />
          {pendingSwitch && (
            <PlatformSwitchDialog
              linkedPlatform={pendingSwitch.linkedPlatform}
              leagueName={pendingSwitch.leagueName}
              targetPlatform={pendingSwitch.targetPlatform}
              onConfirm={() => switchAndDisconnect(pendingSwitch.target)}
              onCancelled={() => setPendingTarget(null)}
            />
          )}
          {/* The league's own tab is not on offer (Yahoo between seasons), so no panel names the
              link. */}
          {linkedOffTab && (
            <SyncedLine
              leagueName={linkedOffTab}
              disconnectable={true}
              onDisconnected={() => onDisconnected?.('button')}
            />
          )}
          {provider === 'yahoo' && (
            <YahooLeagueSync
              lastSync={lastSync}
              disconnectable={linkedPlatform === 'yahoo'}
              onSynced={(result) => onYahooSynced?.(result)}
              onDisconnected={() => onDisconnected?.('button')}
            />
          )}
          {provider === 'espn' && (
            <EspnLeagueSync
              lastLeagueId={lastEspnLeagueId}
              lastSyncedAt={lastEspnSyncedAt}
              lastLeagueName={lastEspnLeagueName}
              disconnectable={linkedPlatform === 'espn'}
              onSynced={(result) => onEspnSynced?.(result)}
              onDisconnected={() => onDisconnected?.('button')}
            />
          )}
        </>
      ) : (
        // No platform can be synced (Yahoo between seasons, ESPN off), yet a league imported
        // while one could still owns the settings, and disconnecting is how they come back.
        linkedLeagueName && (
          <SyncedLine
            leagueName={linkedLeagueName}
            disconnectable={true}
            onDisconnected={() => onDisconnected?.('button')}
          />
        )
      )}
    </app-league-sync>
  );
}
