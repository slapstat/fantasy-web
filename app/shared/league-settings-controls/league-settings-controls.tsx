import { useState } from 'react';
import { useLocation } from 'react-router';
import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import type { ScoringType } from '../../../src/app/models/projection.model';
import type { ScoringStatKey, UtilityStatKey } from '../../../src/app/models/stat-key.model';
import {
  type LeagueSettings,
  withEspnImport,
  withYahooImport,
} from '../../../src/app/shared/league-settings/league-settings';
import { returnedTo } from '../../leagues/connect-return';
import { moduleClasses } from '../class-names';
import { ColumnsMenu } from '../columns-menu/columns-menu';
import { Icon } from '../icon/icon';
import { LeagueImportButton } from '../league-import-button/league-import-button';
import { LeagueSettingsMenu } from '../league-settings-menu/league-settings-menu';
import {
  type DisconnectCause,
  type EspnSyncResult,
  LeagueSync,
  type YahooSyncResult,
} from '../league-sync/league-sync';
import { LeagueSyncDialog } from '../league-sync/league-sync-dialog';
import { routerUrl } from '../link/router-href';
import { Popover } from '../popover/popover';
import { Tooltip } from '../tooltip/tooltip';
import styles from './league-settings-controls.module.css';

const cx = moduleClasses(styles);

export interface LeagueSettingsControlsProps {
  readonly settings: LeagueSettings;
  readonly onSettingsChange?: (settings: LeagueSettings) => void;
  /** Whether League setup sets the size and roster; the draft setup asks for those itself, and the goalie minimum with them. */
  readonly sizing?: boolean;
  /** Whether the import is offered here; the draft settings give the league a section of its own. */
  readonly importing?: boolean;
}

/**
 * The league a board is ranked by, set before it exists: Angular's
 * `<app-league-settings-controls>`, whose comment says where it is drawn, why the points weights
 * are not among its controls, and why an imported league holds the league type and the scoring
 * stats (`lockedBy`) until it is disconnected in the import.
 *
 * Angular's two-way `settings` is the value and `onSettingsChange`. Each change is worked out from
 * the `settings` given, which the host keeps and hands back, as every Angular host binds it.
 */
export function LeagueSettingsControls({
  settings,
  onSettingsChange,
  sizing = true,
  importing = true,
}: LeagueSettingsControlsProps) {
  const location = useLocation();
  /**
   * The import dialog, open from the start when this page is where a Yahoo connect started in it
   * comes back to: the consent reloads the page, and the dialog is where the user was left. Asked
   * once, as Angular's constructor asks, whether the import is offered here or not.
   */
  const [backFromYahoo] = useState(() =>
    returnedTo(
      routerUrl(new URL(location.pathname + location.search, 'http://router.url'), location.hash),
    ),
  );
  const [showSyncDialog, setShowSyncDialog] = useState(backFromYahoo);

  const syncedLeagueName = importing
    ? (settings.yahooSync?.leagueName ?? settings.espnSync?.leagueName ?? null)
    : null;

  /** The league these settings were imported from, which holds them; wherever it is imported. */
  const lockedBy = settings.yahooSync?.leagueName ?? settings.espnSync?.leagueName ?? null;

  /**
   * A points league with nothing imported has nothing behind League setup — see the editor's. Nor
   * does a category league that neither sizes nor imports: the goalie minimum is all the menu
   * would hold, and the draft setup asks for that beside the scoring instead.
   */
  const hasLeagueSetup = (settings.scoringType === 'category' && sizing) || !!syncedLeagueName;

  function patch(change: Partial<LeagueSettings>): void {
    onSettingsChange?.({ ...settings, ...change });
  }

  function selectScoringType(scoringType: ScoringType): void {
    if (lockedBy === null) {
      patch({ scoringType });
    }
  }

  /** Lets go of the league; the settings stay as they are, the user's now. */
  function disconnect(cause: DisconnectCause = 'button'): void {
    patch({ yahooSync: null, espnSync: null });
    // A switch to the other platform lets go of the league to sync one there: the dialog stays.
    if (cause === 'button') {
      setShowSyncDialog(false);
    }
  }

  function toggleScoringColumn(statKey: ScoringStatKey): void {
    patch({ activeScoringColumns: toggled(settings.activeScoringColumns, statKey) });
  }

  function toggleUtilityColumn(statKey: UtilityStatKey): void {
    patch({
      activeUtilityColumns: toggled<UtilityStatKey>(settings.activeUtilityColumns, statKey),
    });
  }

  function applyYahoo(result: YahooSyncResult): void {
    onSettingsChange?.(withYahooImport(settings, result));
    closeSyncDialogUnlessThereIsMoreToSay(result.settings.unsupportedStats);
  }

  function applyEspn(result: EspnSyncResult): void {
    onSettingsChange?.(withEspnImport(settings, result));
    closeSyncDialogUnlessThereIsMoreToSay(result.settings.unsupportedStats);
  }

  /**
   * As in the editor: a clean import is finished the moment it lands, and one that could not map
   * every stat keeps the dialog open, since that list is the only place the user is told.
   */
  function closeSyncDialogUnlessThereIsMoreToSay(unsupportedStats: string[]): void {
    if (!unsupportedStats.length) {
      setShowSyncDialog(false);
    }
  }

  return (
    <app-league-settings-controls>
      <div className={cx('league-controls')}>
        <Tooltip text={lockedBy ? 'Set by ' + lockedBy : null}>
          <div className={cx('segmented')} role="group" aria-label="League type">
            <button
              type="button"
              aria-pressed={settings.scoringType === 'points'}
              disabled={lockedBy !== null && settings.scoringType !== 'points'}
              onClick={() => selectScoringType('points')}
            >
              Points
            </button>
            <button
              type="button"
              aria-pressed={settings.scoringType === 'category'}
              disabled={lockedBy !== null && settings.scoringType !== 'category'}
              onClick={() => selectScoringType('category')}
            >
              Category
            </button>
          </div>
        </Tooltip>

        {hasLeagueSetup ? (
          <Popover
            trigger={
              <button type="button" className={cx('btn btn-secondary btn-sm league-setup')}>
                <Icon name="sliders" />
                League setup
              </button>
            }
          >
            <LeagueSettingsMenu
              scoringType={settings.scoringType}
              sizing={sizing}
              syncedLeagueName={syncedLeagueName}
              onManageSync={() => setShowSyncDialog(true)}
              leagueSize={settings.leagueSize}
              onLeagueSizeChange={(leagueSize: number) => patch({ leagueSize })}
              rosterSlots={settings.rosterSlots}
              onRosterSlotsChange={(rosterSlots: RosterSlots) => patch({ rosterSlots })}
              minGoalieGames={settings.minGoalieGames}
              onMinGoalieGamesChange={(minGoalieGames: number) => patch({ minGoalieGames })}
            />
          </Popover>
        ) : null}

        <Popover
          trigger={
            <button type="button" className={cx('btn btn-secondary btn-sm stats')}>
              <Icon name="columns" />
              Stats
            </button>
          }
        >
          <ColumnsMenu
            activeScoringColumns={settings.activeScoringColumns}
            activeUtilityColumns={settings.activeUtilityColumns}
            lockedBy={lockedBy}
            onScoringToggled={toggleScoringColumn}
            onUtilityToggled={toggleUtilityColumn}
          />
        </Popover>

        {importing ? (
          <LeagueImportButton
            yahooSync={settings.yahooSync}
            espnSync={settings.espnSync}
            onPressed={() => setShowSyncDialog(true)}
          />
        ) : null}
      </div>

      {importing && showSyncDialog ? (
        <LeagueSyncDialog onClosed={() => setShowSyncDialog(false)}>
          <LeagueSync
            lastSync={settings.yahooSync}
            openOnYahoo={backFromYahoo}
            lastEspnLeagueId={settings.lastEspnLeagueId}
            lastEspnSyncedAt={settings.espnSync?.syncedAt ?? null}
            lastEspnLeagueName={settings.espnSync?.leagueName ?? null}
            onYahooSynced={applyYahoo}
            onEspnSynced={applyEspn}
            onDisconnected={disconnect}
          />
        </LeagueSyncDialog>
      ) : null}
    </app-league-settings-controls>
  );
}

function toggled<T>(members: ReadonlySet<T>, member: T): Set<T> {
  const next = new Set(members);
  if (!next.delete(member)) {
    next.add(member);
  }
  return next;
}
