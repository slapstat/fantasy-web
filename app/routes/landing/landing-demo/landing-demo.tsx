import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { createDefaultProjectionState } from '../../../../src/app/draft-projection/projection-defaults';
import type { Projection } from '../../../../src/app/models/projection.model';
import { stashPendingProjection } from '../../../../src/app/services/pending-projection';
import type { ProjectionState } from '../../../../src/app/services/projection-serializer';
import { ProjectionSerializer } from '../../../../src/app/services/projection-serializer-core';
import { StatInfo } from '../../../../src/app/services/stat-info';
import { environment } from '../../../../src/environments/environment';
import { moduleClasses } from '../../../shared/class-names';
import { ErrorState } from '../../../shared/error-state/error-state';
import {
  type FullSeasonConfig,
  FullSeasonDialog,
} from '../../../shared/full-season-dialog/full-season-dialog';
import { Icon } from '../../../shared/icon/icon';
import { AppLink } from '../../../shared/link/app-link';
import { LoadingIndicator } from '../../../shared/loading-indicator/loading-indicator';
import { OffseasonDataNotice } from '../../../shared/offseason-data-notice/offseason-data-notice';
import {
  PlayerProjectionsTable,
  type PlayerProjectionsTableHandle,
} from '../../../shared/player-projections-table/player-projections-table';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import { useLandingPlayers } from '../landing-players';
import styles from './landing-demo.module.css';

const cx = moduleClasses(styles);

const serializer = new ProjectionSerializer();
const statInfo = new StatInfo();

/**
 * How much of the player list the demo shows. The BFF still sends every player (the editor needs
 * them all to rank and score), but only the top slice is rendered, because seeing the whole board
 * is the thing an account buys you.
 */
const DEMO_VISIBLE_PLAYERS = 50;

/**
 * The demo's edits, by the same names as the signed-in editor's: the demo is the real editor, and
 * the only difference is that saving requires an account.
 */
function demoState(): ProjectionState {
  return {
    ...createDefaultProjectionState((key) => statInfo.isRateStat(key)),
    // The demo's rows are every player's real stats, which is what a projection seeded from last
    // season starts as, so one redeemed into an account keeps being topped up that way. The demo
    // has no way to correct a position, so a board redeemed from it starts on whatever the read
    // model reports, which is where a new projection starts anyway.
    playerBasis: 'last_season',
  };
}

/** The live editor on the landing page: Angular's `<app-landing-demo>`. */
export function LandingDemo() {
  const navigate = useNavigate();
  // The pool is the landing page's, shared with the lineup card above: one request for both.
  const { players, isLoading, error, reload } = useLandingPlayers();
  const [doc, setDoc] = useState(demoState);
  // The GP column's full-season action, wired exactly as the editor wires it. Without the dialog
  // behind it the button in the header would be dead, so it comes along with the rest.
  const [showFullSeasonDialog, setShowFullSeasonDialog] = useState(false);
  const table = useRef<PlayerProjectionsTableHandle>(null);
  /** The table's rows as it last reported them: Angular's `table()?.playerProjections()`. */
  const rows = useRef<Projection[]>([]);

  // Named in the tooltip. Naming a platform whose sync is turned off would advertise something
  // the editor then doesn't offer, which is what happened on staging while Yahoo was down for
  // the off-season.
  const syncablePlatforms = [
    environment.yahooSyncDisabled ? null : 'Yahoo',
    environment.espnLeaguesEnabled ? 'ESPN' : null,
  ]
    .filter(Boolean)
    .join(' or ');

  const [setField] = useState(() => {
    const setter =
      <K extends keyof ProjectionState>(key: K) =>
      (value: ProjectionState[K]) =>
        setDoc((state) => ({ ...state, [key]: value }));
    return {
      scoringType: setter('scoringType'),
      statWeights: setter('statWeights'),
      activeScoringColumns: setter('activeScoringColumns'),
      activeUtilityColumns: setter('activeUtilityColumns'),
      leagueSize: setter('leagueSize'),
      rosterSlots: setter('rosterSlots'),
      minGoalieGames: setter('minGoalieGames'),
      scaleSettings: setter('scaleSettings'),
      decimalSettings: setter('decimalSettings'),
      useDefaultDecimals: setter('useDefaultDecimals'),
    };
  });

  /**
   * Hand the demo's edits off to the sign-up: stash them, then send the visitor to register. The
   * projections list redeems the stash once they're authenticated, so the work they did here
   * survives the round trip instead of dying with this component.
   */
  const saveProjection = () => {
    stashPendingProjection(
      serializer.toProjectionData({ ...doc, playerProjections: rows.current }),
    );
    void navigate('/register');
  };

  const applyFullSeason = (config: FullSeasonConfig) => {
    table.current?.applyFullSeasonGames(
      config.scaleStats,
      config.minGamesToScale,
      config.scaleGoalies,
    );
    setShowFullSeasonDialog(false);
  };

  if (isLoading) {
    return (
      <app-landing-demo>
        <LoadingIndicator />
      </app-landing-demo>
    );
  }
  if (error) {
    return (
      <app-landing-demo>
        <ErrorState
          title="Couldn't load the demo"
          message="We couldn't load the player data. Check your connection and try again."
          error={error}
          onRetry={reload}
        />
      </app-landing-demo>
    );
  }
  return (
    <app-landing-demo>
      <div className={cx('demo-card')}>
        <OffseasonDataNotice />

        {/* Bound exactly as the signed-in editor binds it, column controls included: the settings
            live in the table's own toolbar and header menus there, so a demo that kept the old
            settings panel above the table was showing a screen the product no longer has. */}
        <PlayerProjectionsTable
          handle={table}
          scoringType={doc.scoringType}
          onScoringTypeChange={setField.scoringType}
          statWeights={doc.statWeights}
          onStatWeightsChange={setField.statWeights}
          players={players}
          columnControls
          activeScoringColumns={doc.activeScoringColumns}
          onActiveScoringColumnsChange={setField.activeScoringColumns}
          activeUtilityColumns={doc.activeUtilityColumns}
          onActiveUtilityColumnsChange={setField.activeUtilityColumns}
          leagueSize={doc.leagueSize}
          onLeagueSizeChange={setField.leagueSize}
          rosterSlots={doc.rosterSlots}
          onRosterSlotsChange={setField.rosterSlots}
          minGoalieGames={doc.minGoalieGames}
          onMinGoalieGamesChange={setField.minGoalieGames}
          scaleSettings={doc.scaleSettings}
          onScaleSettingsChange={setField.scaleSettings}
          decimalSettings={doc.decimalSettings}
          onDecimalSettingsChange={setField.decimalSettings}
          useDefaultDecimals={doc.useDefaultDecimals}
          onUseDefaultDecimalsChange={setField.useDefaultDecimals}
          showFullSeasonButton
          maxVisiblePlayers={DEMO_VISIBLE_PLAYERS}
          onFullSeasonRequested={() => setShowFullSeasonDialog(true)}
          onPlayerProjectionsChange={(projections) => {
            rows.current = projections;
          }}
          tableActions={
            <button
              table-actions=""
              type="button"
              className={cx('btn btn-primary btn-sm demo-save')}
              onClick={saveProjection}
            >
              Save projection
            </button>
          }
          toolbarActions={
            // The editor's Import league button, in the same toolbar slot and with the same icon.
            // Importing needs an account, so this one leads to the sign-up instead of the sync
            // dialog, and the tooltip says so rather than the button opening onto a dead end.
            // Secondary rather than primary: on this page the primary is Save projection, and two
            // filled buttons stacked in the same header read as two competing calls to action. It
            // goes entirely when no platform can be synced at all, as in the signed-in editor.
            syncablePlatforms && (
              <Tooltip
                text={`Sign in to import your ${syncablePlatforms} league settings and roster`}
              >
                <AppLink
                  table-toolbar-actions=""
                  to="/register"
                  className={cx('btn btn-secondary btn-sm demo-import')}
                >
                  <Icon name="import" />
                  {' Import league '}
                </AppLink>
              </Tooltip>
            )
          }
        />

        {showFullSeasonDialog && (
          <FullSeasonDialog
            onConfirm={applyFullSeason}
            onCancelled={() => setShowFullSeasonDialog(false)}
          />
        )}
      </div>
    </app-landing-demo>
  );
}
