import { useQuery } from '@tanstack/react-query';
import {
  type ChangeEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import type { EspnSync } from '../../../src/app/api/models/espn-sync';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { ProjectionData } from '../../../src/app/api/models/projection-data';
import type { ProjectionOrigin } from '../../../src/app/api/models/projection-origin';
import type { UpdateProjectionData } from '../../../src/app/api/models/update-projection-data';
import type { YahooSync } from '../../../src/app/api/models/yahoo-sync';
import { createDefaultProjectionState } from '../../../src/app/draft-projection/projection-defaults';
import { wantsRenameOnOpen, RENAME_ON_OPEN } from '../../../src/app/draft-projection/rename-intent';
import type { Player } from '../../../src/app/models/player.model';
import { applyPositionOverrides } from '../../../src/app/models/position-override';
import type { SkaterPosition } from '../../../src/app/models/position.model';
import type { Projection } from '../../../src/app/models/projection.model';
import type { ScoringStatKey, SkaterUtilityStatKey } from '../../../src/app/models/stat-key.model';
import { ProjectionCalculation } from '../../../src/app/services/projection-calculation';
import { ProjectionRanking } from '../../../src/app/services/projection-ranking';
import { ProjectionSerializer } from '../../../src/app/services/projection-serializer-core';
import type { ProjectionState } from '../../../src/app/services/projection-serializer';
import { rowsToPublish } from '../../../src/app/services/projection-share-rows';
import { StatInfo } from '../../../src/app/services/stat-info';
import { useBeforeLeavingForAngular } from '../../coexistence/before-leaving';
import { HttpError, isNotFound } from '../../http/http-error';
import { returnedTo } from '../../leagues/connect-return';
import {
  copyFromShare,
  getPlayers,
  getShare,
  loadProjection,
  shareProjection,
  updateProjection,
} from '../../projections/projection-api';
import { authGuard } from '../../session/guards';
import { useAlive } from '../../shared/alive';
import { useBoundValue } from '../../shared/bound-value';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon } from '../../shared/icon/icon';
import { LeagueImportButton } from '../../shared/league-import-button/league-import-button';
import {
  type DisconnectCause,
  type EspnSyncResult,
  LeagueSync,
  type YahooSyncResult,
} from '../../shared/league-sync/league-sync';
import { LeagueSyncDialog } from '../../shared/league-sync/league-sync-dialog';
import { AppLink } from '../../shared/link/app-link';
import { routerUrl } from '../../shared/link/router-href';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { OffseasonDataNotice } from '../../shared/offseason-data-notice/offseason-data-notice';
import { PlayerPoolNotice } from '../../shared/player-pool-notice/player-pool-notice';
import {
  PlayerProjectionsTable,
  type PlayerProjectionsTableHandle,
  type SaveStatus,
} from '../../shared/player-projections-table/player-projections-table';
import { ShareDialog } from '../../shared/share-dialog/share-dialog';
import { notifications } from '../../shared/toast/notifications';
import { Tooltip } from '../../shared/tooltip/tooltip';
import type { Route } from './+types/draft-projection';
import styles from './draft-projection.module.css';
import {
  type FullSeasonConfig,
  FullSeasonDialog,
} from '../../shared/full-season-dialog/full-season-dialog';

const cx = moduleClasses(styles);

/** The model code the editor runs, one of each, as Angular's root injector holds one of each. */
const serializer = new ProjectionSerializer();
const statInfo = new StatInfo();
const ranking = new ProjectionRanking(new ProjectionCalculation());

/** How long the editor waits after the last change before it saves: Angular's, to the millisecond. */
export const AUTOSAVE_DEBOUNCE_MS = 1200;

/** The editor's own players read, a key of its own so no other page's pool stands in for it. */
const PLAYERS_KEY = ['projection-editor', 'players'] as const;

export function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

/** The saves the page has sent, and what it last sent: Angular's private fields, outside render. */
interface Saves {
  lastSavedJson: string;
  lastSavedPlayersJson: string;
  /** The state as of the last change, whether or not the debounce has run out on it yet. */
  pending: ProjectionState | null;
  /** Settles once every save sent so far has been answered, or given up with the page. */
  answered: Promise<unknown>;
  /**
   * Whether this projection has a public link. A shared projection is published again after every
   * save, so the link follows it. Null until the first save has asked, and again after an answer
   * that failed, so the next save asks again rather than guessing.
   */
  isShared: boolean | null;
}

/** What a save reads at the moment it is sent, as Angular's signals hand it the current values. */
interface Live {
  projectionId: string | null;
  projectionName: string;
  autosaveEnabled: boolean;
  playersUnavailable: boolean;
  /** The pool as the read model reports it, before the owner's position corrections. */
  pool: Player[];
  doc: ProjectionState;
  /** The table's rows as it last reported them; null while there is no table. */
  tableRows: Projection[] | null;
  loadedProjections: Projection[] | null;
}

/**
 * The projection editor, `/projections/:id`: one editor per projection. A copy of a follow is
 * opened from the follow's own page, and the router keeps a page whose id alone changed, so the
 * key is what opens the copy. Angular's page has no such thing, and stayed on the follow.
 */
export default function DraftProjection() {
  const { id } = useParams();
  return <Editor key={id} />;
}

/**
 * Angular's `DraftProjectionComponent`. The table is `PlayerProjectionsTable`; this holds the
 * projection as a document — its settings, the league it came from, its draft and corrections —
 * and saves it a moment after every change. It reads its id once, as it is created.
 */
function Editor() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const alive = useAlive();

  /** The route's id, read once as Angular's `ngOnInit` reads the snapshot. */
  const [routeId] = useState(() => params['id'] ?? null);

  /**
   * Whether the navigation that opened this page asked for the rename to be waiting — which the
   * two places that take a copy of a shared projection do, since the server names a copy after
   * the share it came from. Read once, as the page is created, and spent at once (see
   * `consumeRenameIntent`) so a reload does not open the rename a second time.
   */
  const [renameOnOpen] = useState(() => wantsRenameOnOpen(location.state));

  /**
   * The import dialog, open from the start when this page is where a Yahoo connect started in it
   * comes back to: the consent reloads the page, and the dialog is where the user was left.
   */
  const [backFromYahoo] = useState(() =>
    returnedTo(
      routerUrl(new URL(location.pathname + location.search, 'http://router.url'), location.hash),
    ),
  );

  const table = useRef<PlayerProjectionsTableHandle>(null);

  const [projectionName, setProjectionNameState] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [loadedProjections, setLoadedProjections] = useState<Projection[] | null>(null);
  const [projectionId, setProjectionId] = useState<string | null>(null);
  /**
   * The share link this projection follows, on a follow, and null on everything else. It is the
   * one thing that says a projection is a follow: `kind: 'imported'` does not, since a
   * spreadsheet import carries that kind and is the user's own rows.
   */
  const [origin, setOrigin] = useState<ProjectionOrigin | null>(null);
  /**
   * A follow is a mirror of somebody else's projection, rewritten whenever they share it again,
   * and the server keeps nothing this page could send but the draft. So the page does not offer
   * the controls: no rename, no settings, no columns, no editable stats, no Share. What it offers
   * instead is a copy, which is the user's own and editable.
   */
  const isFollow = origin !== null;
  const [copyingFollow, setCopyingFollow] = useState(false);
  const [projectionLoaded, setProjectionLoaded] = useState(false);
  const [autosaveEnabled, setAutosaveEnabled] = useState(false);

  /**
   * Everything a save carries but the rows, which live in the table: Angular's separate signals
   * (`scoringType`, `statWeights`, … `positionOverrides`), as one value. Every change goes through
   * `updateDoc`, which the save code reads straight after, as it reads a signal just set.
   */
  const [doc, setDoc] = useState<ProjectionState>(() =>
    createDefaultProjectionState((key) => statInfo.isRateStat(key)),
  );
  /** The table's rows as it last reported them: Angular's `table()?.playerProjections()`. */
  const [tableRows, setTableRows] = useState<Projection[] | null>(null);
  /** Whether the table is narrowed to the new players. The notice and the table share it. */
  const [newPlayersOnly, setNewPlayersOnly] = useState(false);

  const [showFullSeasonDialog, setShowFullSeasonDialog] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [showSyncDialog, setShowSyncDialog] = useState(backFromYahoo);

  /** Angular's `playersResource`: the pool, read on each visit. */
  const playersQuery = useQuery({
    queryKey: PLAYERS_KEY,
    queryFn: () => getPlayers(),
    gcTime: 0,
  });
  const pool = useMemo(() => playersQuery.data ?? [], [playersQuery.data]);

  /**
   * The pool this projection is drafted against: what the read model reports, with the owner's
   * corrections applied. Every reader downstream — the position filter, the row label, the
   * draft's slot eligibility, a published share — sees the corrected positions, because the
   * correction happens once here rather than at each of them.
   */
  const players = useMemo(
    () => applyPositionOverrides(pool, doc.positionOverrides),
    [pool, doc.positionOverrides],
  );

  /**
   * Angular's resource settling is not the same as it having returned anything: a 200 carrying an
   * empty list never reaches the error handling below. An editor with no player read model cannot
   * rank, filter or name a single row, so it shows the error state rather than a table that looks
   * like an empty projection.
   */
  const playersUnavailable = players.length === 0;
  const playersLoadFailure = playersQuery.error ?? undefined;
  const isLoading = playersQuery.isFetching || !projectionLoaded;

  const saves = useRef<Saves>({
    lastSavedJson: '',
    lastSavedPlayersJson: '',
    pending: null,
    answered: Promise.resolve(),
    isShared: null,
  });
  const live = useRef<Live>({
    projectionId,
    projectionName,
    autosaveEnabled,
    playersUnavailable,
    pool,
    doc,
    tableRows,
    loadedProjections,
  });
  useLayoutEffect(() => {
    live.current.playersUnavailable = playersUnavailable;
    live.current.pool = pool;
  }, [playersUnavailable, pool]);

  /** Sets the document and the copy the save code reads, so a save straight after sees it. */
  const updateDoc = useCallback((change: (current: ProjectionState) => ProjectionState) => {
    const next = change(live.current.doc);
    live.current.doc = next;
    setDoc(next);
  }, []);

  const setField = useMemo(() => {
    const field =
      <K extends keyof ProjectionState>(key: K) =>
      (value: ProjectionState[K]) =>
        updateDoc((current) =>
          Object.is(current[key], value) ? current : { ...current, [key]: value },
        );
    return {
      scoringType: field('scoringType'),
      statWeights: field('statWeights'),
      activeScoringColumns: field('activeScoringColumns'),
      activeUtilityColumns: field('activeUtilityColumns'),
      leagueSize: field('leagueSize'),
      rosterSlots: field('rosterSlots'),
      minGoalieGames: field('minGoalieGames'),
      scaleSettings: field('scaleSettings'),
      decimalSettings: field('decimalSettings'),
      useDefaultDecimals: field('useDefaultDecimals'),
      manualRanking: field('manualRanking'),
    };
  }, [updateDoc]);

  const onTableRows = useCallback((rows: Projection[]) => {
    live.current.tableRows = rows;
    setTableRows(rows);
  }, []);

  const setProjectionName = (name: string) => {
    live.current.projectionName = name;
    setProjectionNameState(name);
  };

  const buildState = useCallback(
    (): ProjectionState => ({
      ...live.current.doc,
      playerProjections: live.current.tableRows ?? live.current.loadedProjections ?? [],
    }),
    [],
  );

  /** The league these settings were imported from, whichever platform it was. */
  const syncedLeagueName = doc.yahooSync?.leagueName ?? doc.espnSync?.leagueName ?? null;

  /** The players the server added that the owner has not acknowledged, as the table wants them. */
  const newPlayerIds = useMemo<ReadonlySet<number> | null>(
    () => (doc.unacknowledgedNewPlayerIds.length ? new Set(doc.unacknowledgedNewPlayerIds) : null),
    [doc.unacknowledgedNewPlayerIds],
  );

  const draftLinkLabel = draftLinkLabelOf(doc.draft);

  /**
   * Publishes the board again when the projection has a link, so the link shows what was just
   * saved. It runs after the save rather than beside it because the server copies the settings,
   * name and position corrections from the stored projection, and only the rows from here.
   */
  const publishIfShared = useCallback(
    async (id: string, state: ProjectionState, players: Player[]): Promise<unknown> => {
      const known = saves.current.isShared;
      const shared = known === null ? await checkShared(id, saves.current) : known;
      return shared ? shareProjection(id, rowsToPublish(ranking, state, players)) : null;
    },
    [],
  );

  /**
   * The update to send. The player rows are ~0.5 MB and most edits — a stat weight, a column,
   * a draft pick — leave them untouched, so they are sent only when they actually changed and
   * the server keeps the stored ones otherwise.
   *
   * The baseline is advanced only once a save has succeeded. Advancing it optimistically would
   * mean a failed save leaves the server holding the old rows while we believe it has the new
   * ones, and the next save would omit them — losing the edit in silence.
   */
  const payload = useCallback((data: ProjectionData): UpdateProjectionData => {
    if (JSON.stringify(data.players) === saves.current.lastSavedPlayersJson) {
      return {
        settings: data.settings,
        draft: data.draft,
        positionOverrides: data.positionOverrides,
      };
    }
    return data;
  }, []);

  /**
   * @param cancelOnDestroy whether the answer goes with the page. Every save but the last one
   *     does: there is another behind it, and a page that is gone has nothing to do with the
   *     answer. The save on the way out is the exception, since dropping it is the bug.
   */
  const save = useCallback(
    (state: ProjectionState, { cancelOnDestroy }: { cancelOnDestroy: boolean }): void => {
      const now = live.current;
      const id = now.projectionId;
      // The pool check is the load-bearing one, not belt-and-braces on serializedState: without a
      // player read model the table holds nothing worth saving, and writing that back is how a
      // projection gets destroyed by a page that merely failed to load.
      if (!now.autosaveEnabled || !id || now.playersUnavailable) {
        return;
      }
      const data = serializer.toProjectionData(state);
      const json = JSON.stringify(data);
      if (json === saves.current.lastSavedJson) {
        return;
      }
      // Moved on with the save, so the flush on the way out does not send an older state back
      // over one that was saved on its own action since.
      saves.current.pending = state;
      saves.current.lastSavedJson = json;
      setSaveStatus('saving');
      // Taken now: the save on the way out answers after the page, and its read, are gone.
      const players = now.pool;
      const stillWanted = () => !cancelOnDestroy || alive.current;
      const answered = updateProjection(id, { name: now.projectionName, data: payload(data) })
        .then(async () => {
          if (!stillWanted()) {
            return;
          }
          saves.current.lastSavedPlayersJson = JSON.stringify(data.players);
          // Not "saved" until the link shows it too, or the status would say done over a page
          // still showing the board from before.
          await publishIfShared(id, state, players);
          if (stillWanted()) {
            setSaveStatus('saved');
          }
        })
        .catch(() => {
          if (stillWanted()) {
            setSaveStatus('error');
          }
        });
      saves.current.answered = Promise.all([saves.current.answered, answered]);
    },
    [alive, payload, publishIfShared],
  );

  const autosave = useCallback(() => {
    save(buildState(), { cancelOnDestroy: true });
  }, [save, buildState]);

  /**
   * What the unmount sends, sent before the tab moves to a page Angular serves: a page load that
   * ends this page without unmounting it, and would cut off a save still on its way. Settles once
   * every save sent has been answered.
   */
  const finishSaving = useCallback((): Promise<unknown> => {
    if (saves.current.pending) {
      save(saves.current.pending, { cancelOnDestroy: false });
    }
    return saves.current.answered;
  }, [save]);
  useBeforeLeavingForAngular(finishSaving);

  // Every piece of state a save would carry, whenever any of it changes, arms the debounce. It
  // deliberately stops at the state object: serializing it is ~0.5 MB of JSON, and doing that on
  // every keystroke and every column tick only to have the debounce throw the result away charged
  // the full cost to each of them. `autosave` serializes once, after the typing stops, and compares
  // against the last save.
  const saveable = autosaveEnabled && !playersUnavailable;
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (saveable) {
      // Held on to before the debounce, so the save on the way out has the rows as they were
      // while the table was still there.
      saves.current.pending = buildState();
    }
    if (debounce.current !== null) {
      clearTimeout(debounce.current);
    }
    debounce.current = setTimeout(() => {
      debounce.current = null;
      autosave();
    }, AUTOSAVE_DEBOUNCE_MS);
  }, [saveable, doc, tableRows, loadedProjections, buildState, autosave]);

  /**
   * Leaving the page is what the debounce cannot survive: the pending save goes with the page, so
   * an edit made inside the last `AUTOSAVE_DEBOUNCE_MS` was lost — and the last edit before
   * leaving is the likeliest one there is. It goes out here instead, detached, because the request
   * has to outlive the page that started it.
   *
   * This covers leaving the page, not leaving the app: closing or reloading the tab never reaches
   * an unmount, and a browser will not wait for a request on the way out either. Anything that
   * must be kept is saved on its own action — see `acknowledgeNewPlayers`. A move to a page
   * Angular serves leaves the app too, but one the app starts itself, so it sends the save first
   * and waits for it (`finishSaving`).
   */
  const latestSave = useRef(save);
  useLayoutEffect(() => {
    latestSave.current = save;
  }, [save]);
  useEffect(
    () => () => {
      if (debounce.current !== null) {
        clearTimeout(debounce.current);
      }
      const pending = saves.current.pending;
      if (pending) {
        latestSave.current(pending, { cancelOnDestroy: false });
      }
    },
    [],
  );

  const startRename = useCallback(() => {
    setRenameValue(live.current.projectionName);
    setRenameError(null);
    setIsRenaming(true);
  }, []);

  const applyState = (state: ProjectionState) => {
    const { playerProjections, ...settings } = state;
    updateDoc(() => ({ ...settings, playerProjections }));
    live.current.loadedProjections = playerProjections;
    setLoadedProjections(playerProjections);
  };

  // Angular's `ngOnInit`: the page opens the projection its address names, once.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) {
      return;
    }
    opened.current = true;
    if (!routeId) {
      void navigate('/projections');
      return;
    }
    consumeRenameIntent(renameOnOpen);
    loadProjection(routeId).then(
      (projection) => {
        if (!alive.current) {
          return;
        }
        // A draft is not a projection anyone edits — it holds picks, and a copy of the board
        // they were made against. Reaching this URL for one means the draft is wanted.
        if (projection.kind === 'draft') {
          void navigate(`/drafts/${encodeURIComponent(projection.id)}`);
          return;
        }
        live.current.projectionId = projection.id;
        setProjectionId(projection.id);
        live.current.projectionName = projection.name;
        setProjectionNameState(projection.name);
        const from = projection.origin ?? null;
        setOrigin(from);
        const state = serializer.fromProjectionData(projection.data);
        applyState(state);
        const loaded = serializer.toProjectionData(state);
        saves.current.lastSavedJson = JSON.stringify(loaded);
        saves.current.lastSavedPlayersJson = JSON.stringify(loaded.players);
        setProjectionLoaded(true);
        // A follow has nothing to autosave: the page offers no control that changes it, and the
        // server would keep only the draft out of anything sent anyway.
        live.current.autosaveEnabled = from === null;
        setAutosaveEnabled(from === null);
        if (renameOnOpen && from === null) {
          startRename();
        }
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        if (isNotFound(error)) {
          notifications.notice(
            "That projection isn't in this account. It may have been deleted, or belong to another account.",
          );
        } else {
          notifications.error("Couldn't open the projection. Please try again.");
        }
        void navigate('/projections');
      },
    );
    // Once, as `ngOnInit` runs once: see the page's comment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Angular's effect on the players read failing.
  const playersError = playersQuery.error;
  useEffect(() => {
    if (playersError) {
      notifications.error("Couldn't load player data. Please try again.");
      void navigate('/projections');
    }
  }, [playersError, navigate]);

  const applyLeagueSettings = (mapped: LeagueProjectionSettingsResponse) =>
    updateDoc((current) => ({
      ...current,
      scoringType: mapped.scoringType,
      activeScoringColumns: new Set(mapped.activeScoringColumns as ScoringStatKey[]),
      activeUtilityColumns: new Set(mapped.activeUtilityColumns as SkaterUtilityStatKey[]),
      leagueSize: mapped.leagueSize != null ? mapped.leagueSize : current.leagueSize,
      rosterSlots: mapped.rosterSlots,
      statWeights: mapped.statWeights
        ? (mapped.statWeights as Record<ScoringStatKey, number>)
        : current.statWeights,
    }));

  /**
   * A sync that had nothing to report is finished the moment it lands, so the dialog gets out of
   * the way and the toolbar states the league it came from. One that could not map every stat
   * keeps the dialog open: that list is the only place the user is told their league scores
   * something this projection cannot hold.
   */
  const closeSyncDialogUnlessThereIsMoreToSay = (unsupportedStats: string[]) => {
    if (!unsupportedStats.length) {
      setShowSyncDialog(false);
    }
  };

  const applyYahooSettings = (result: YahooSyncResult) => {
    applyLeagueSettings(result.settings);
    const yahooSync: YahooSync = {
      leagueName: result.leagueName,
      leagueKey: result.leagueKey,
      syncedAt: new Date().toISOString(),
    };
    updateDoc((current) => ({ ...current, yahooSync, espnSync: null }));
    closeSyncDialogUnlessThereIsMoreToSay(result.settings.unsupportedStats);
  };

  const applyEspnSettings = (result: EspnSyncResult) => {
    applyLeagueSettings(result.settings);
    const espnSync: EspnSync = {
      // ESPN names the league in its settings response; the user only ever typed the id.
      leagueName: result.leagueName ?? result.leagueId,
      leagueId: result.leagueId,
      syncedAt: new Date().toISOString(),
    };
    updateDoc((current) => ({
      ...current,
      espnSync,
      lastEspnLeagueId: result.leagueId,
      // These settings are ESPN's now, so a Yahoo stamp would mislabel them.
      yahooSync: null,
    }));
    closeSyncDialogUnlessThereIsMoreToSay(result.settings.unsupportedStats);
  };

  /**
   * "These settings are mine now": Disconnect league in the import. Only the claim goes, and the
   * settings stay as they are, now editable. `lastEspnLeagueId` stays too, so the next import
   * starts from the league they were on rather than asking for the id again.
   */
  const disconnectLeague = (cause: DisconnectCause = 'button') => {
    updateDoc((current) => ({ ...current, yahooSync: null, espnSync: null }));
    // A switch to the other platform lets go of the league to sync one there: the dialog stays.
    if (cause === 'button') {
      setShowSyncDialog(false);
    }
  };

  const applyFullSeason = (config: FullSeasonConfig) => {
    table.current?.applyFullSeasonGames(
      config.scaleStats,
      config.minGamesToScale,
      config.scaleGoalies,
    );
    setShowFullSeasonDialog(false);
  };

  /**
   * Corrects one skater's positions, or puts them back on the read model's when given null.
   * Autosaves like any other edit: the state this builds is what the save watches.
   *
   * Ticking a position and unticking it again lands back on the read model's answer, and that
   * is no correction: it counted as a change in the header, and once saved it would pin the
   * player there if the pool later gave him a position. So the default comes out of the map.
   */
  const onPositionsChanged = useCallback(
    (change: { playerId: number; positions: SkaterPosition[] | null }) =>
      updateDoc((current) => {
        const next = new Map(current.positionOverrides);
        if (
          change.positions === null ||
          isDefaultPositions(live.current.pool, change.playerId, change.positions)
        ) {
          next.delete(change.playerId);
        } else {
          next.set(change.playerId, change.positions);
        }
        return { ...current, positionOverrides: next };
      }),
    [updateDoc],
  );

  /** Drops every correction at once, putting the whole pool back on the reported positions. */
  const onPositionsReset = useCallback(
    () => updateDoc((current) => ({ ...current, positionOverrides: new Map() })),
    [updateDoc],
  );

  /**
   * The owner has seen the new players. The filter goes with the list, since the notice was the
   * only place to turn it off.
   *
   * Saved on the spot rather than left to the debounce. Every other edit here is one of a run — a
   * keystroke, a column tick — and waiting for the run to end is the whole point; this one is a
   * single click on a notice that then disappears, and what people do next is leave. That
   * dropped the pending save with the page, so the acknowledgement was lost and the notice came
   * back on the next open, having been dismissed. The debounce still fires afterwards and finds
   * nothing to do: `autosave` compares against the payload it last sent.
   */
  const acknowledgeNewPlayers = () => {
    updateDoc((current) => ({ ...current, unacknowledgedNewPlayerIds: [] }));
    setNewPlayersOnly(false);
    autosave();
  };

  /** Published from the dialog: from here on, every save publishes again. */
  const onShared = () => {
    saves.current.isShared = true;
  };

  /**
   * Takes a copy of the projection this one follows, and opens it. The copy is the user's own:
   * editable, shareable, and untouched by anything the author publishes afterwards. It goes
   * through the share token rather than this projection's id, because a copy is of what is
   * published now, and a follow may be a moment behind it.
   */
  const createCopy = () => {
    if (!origin || copyingFollow) {
      return;
    }
    setCopyingFollow(true);
    copyFromShare(origin.shareToken).then(
      (copy) => {
        if (!alive.current) {
          return;
        }
        setCopyingFollow(false);
        void navigate(`/projections/${encodeURIComponent(copy.id)}`, {
          state: { [RENAME_ON_OPEN]: true },
        });
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setCopyingFollow(false);
        // The follow goes when the share does, so a 404 here means the author has just taken
        // the link down and this page is about to be a projection that no longer exists.
        const gone = error instanceof HttpError && error.status === 404;
        notifications.error(
          gone
            ? 'That share link is no longer active.'
            : "Couldn't copy this projection. Please try again.",
        );
      },
    );
  };

  const cancelRename = () => {
    setIsRenaming(false);
    setRenameError(null);
  };

  const onRenameInput = (event: ChangeEvent<HTMLInputElement>) =>
    setRenameValue(event.target.value);

  const saveRename = () => {
    const newName = renameValue.trim();
    const id = projectionId;
    if (!id || renameSaving) {
      return;
    }
    if (!newName) {
      setRenameError('Name cannot be empty.');
      return;
    }
    if (newName === projectionName) {
      cancelRename();
      return;
    }

    const state = buildState();
    const players = pool;
    const data = serializer.toProjectionData(state);
    setRenameSaving(true);
    setRenameError(null);
    updateProjection(id, { name: newName, data: payload(data) }).then(
      () => {
        if (!alive.current) {
          return;
        }
        setProjectionName(newName);
        saves.current.lastSavedPlayersJson = JSON.stringify(data.players);
        saves.current.lastSavedJson = JSON.stringify(data);
        setRenameSaving(false);
        setIsRenaming(false);
        // The name is on the public page too. A failure here is not the rename's: that landed.
        publishIfShared(id, state, players).catch(() => {
          if (alive.current) {
            setSaveStatus('error');
          }
        });
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setRenameSaving(false);
        const conflict = error instanceof HttpError && error.status === 409;
        setRenameError(
          conflict
            ? 'A projection with that name already exists.'
            : "Couldn't rename the projection.",
        );
      },
    );
  };

  /**
   * The rows a share would publish, from the board as it stands. The edited rows live in the
   * table, which is why this goes through `buildState` rather than `loadedProjections`: reading
   * those published the stats the projection was opened with, whatever had been edited since.
   * Worked out only while the dialog is open, so the cost lands only when someone opens it.
   */
  const sharedPlayers = useMemo(
    () =>
      showShareDialog
        ? rowsToPublish(
            ranking,
            { ...doc, playerProjections: tableRows ?? loadedProjections ?? [] },
            pool,
          )
        : [],
    [showShareDialog, doc, tableRows, loadedProjections, pool],
  );

  if (isLoading || playersQuery.isError) {
    // A failed players read leaves for the list straight away (the effect above); Angular's
    // template shows what it showed until then, which is the loading state.
    return (
      <app-draft-projection>
        <LoadingIndicator />
      </app-draft-projection>
    );
  }
  if (playersUnavailable) {
    return (
      <app-draft-projection>
        <ErrorState
          title="Couldn't load player data"
          message="Your projection can't be loaded without player data. Check your connection and try again."
          error={playersLoadFailure}
          onRetry={() => void playersQuery.refetch()}
        />
      </app-draft-projection>
    );
  }

  return (
    <app-draft-projection>
      <div className={cx('draft-projection')}>
        <div className={cx('page-header')}>
          <AppLink to="/projections" className={cx('back-link')}>
            <Icon name="arrow-left" size={14} />
            My Projections
          </AppLink>
          {isRenaming ? (
            <>
              <div className={cx('rename-row')}>
                <RenameField
                  value={renameValue}
                  disabled={renameSaving}
                  onInput={onRenameInput}
                  onSave={saveRename}
                  onCancel={cancelRename}
                />
                <button
                  type="button"
                  className={cx('btn btn-primary btn-sm')}
                  disabled={renameSaving}
                  onClick={saveRename}
                >
                  Save
                </button>
                <button
                  type="button"
                  className={cx('btn btn-secondary btn-sm')}
                  disabled={renameSaving}
                  onClick={cancelRename}
                >
                  Cancel
                </button>
              </div>
              {renameError ? <p className={cx('rename-error')}>{renameError}</p> : null}
            </>
          ) : (
            <>
              <div className={cx('page-header-row')}>
                <h1 className={cx('projection-title')}>
                  {/* A follow is the author's projection, name and all: it is rewritten every
                      time they share it again, so a rename here would last until they next
                      pressed Share. The name is printed instead of offered. */}
                  {isFollow ? (
                    projectionName
                  ) : (
                    <Tooltip text="Rename projection">
                      <button
                        type="button"
                        className={cx('rename-trigger')}
                        aria-label="Rename projection"
                        onClick={startRename}
                      >
                        {projectionName}
                        <span className={cx('rename-icon')} aria-hidden="true">
                          <Icon name="pencil" />
                        </span>
                      </button>
                    </Tooltip>
                  )}
                </h1>
                <div className={cx('page-header-actions')}>
                  {/* Sharing a follow would put the follower's name on the author's work. Copying
                      it is the way to a projection that is theirs to change and to share. */}
                  {isFollow ? (
                    <button
                      type="button"
                      className={cx('btn btn-secondary')}
                      disabled={copyingFollow}
                      onClick={createCopy}
                      data-testid="copy-follow"
                    >
                      {copyingFollow ? (
                        <LoadingIndicator variant="inline" label="Copying" />
                      ) : (
                        <>
                          <Icon name="copy" />
                          Create a copy
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={cx('btn btn-secondary')}
                      onClick={() => setShowShareDialog(true)}
                    >
                      <Icon name="share" />
                      Share
                    </button>
                  )}
                  <AppLink
                    to={`/draft/new/board/${encodeURIComponent(projectionId ?? '')}`}
                    className={cx('btn btn-primary draft-mode-link')}
                  >
                    {draftLinkLabel}
                  </AppLink>
                </div>
              </div>
              {origin ? (
                <p className={cx('follow-note')} data-testid="follow-note">
                  You&apos;re following {origin.authorUsername}&apos;s projection. It&apos;s
                  read-only here.
                </p>
              ) : null}
            </>
          )}
        </div>

        <OffseasonDataNotice />

        <PlayerPoolNotice
          newPlayerCount={doc.unacknowledgedNewPlayerIds.length}
          newPlayersOnly={newPlayersOnly}
          onNewPlayersOnlyChange={setNewPlayersOnly}
          onAcknowledged={acknowledgeNewPlayers}
        />

        <div className={cx('projections-tables')}>
          <PlayerProjectionsTable
            handle={table}
            saveStatus={saveStatus}
            scoringType={doc.scoringType}
            onScoringTypeChange={setField.scoringType}
            statWeights={doc.statWeights}
            onStatWeightsChange={setField.statWeights}
            players={players}
            initialProjections={loadedProjections}
            readOnly={isFollow}
            columnControls={!isFollow}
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
            rankingControls={!isFollow}
            manualRanking={doc.manualRanking}
            onManualRankingChange={setField.manualRanking}
            showFullSeasonButton={!isFollow}
            syncedLeagueName={syncedLeagueName}
            positionControls={!isFollow}
            positionOverrides={doc.positionOverrides}
            newPlayerIds={newPlayerIds}
            newPlayersOnly={newPlayersOnly}
            onNewPlayersOnlyChange={setNewPlayersOnly}
            onManageSyncRequested={openSyncDialog}
            onFullSeasonRequested={openFullSeasonDialog}
            onPositionsChanged={onPositionsChanged}
            onPositionsReset={onPositionsReset}
            onPlayerProjectionsChange={onTableRows}
            toolbarActions={
              // The same slot says two different things. With no league yet it asks for one;
              // once there is one, the button stops asking and starts reporting — same place,
              // same dialog behind it, so re-syncing or switching league is still one click. It
              // is drawn like the settings beside it: filled, it read as the page's main action,
              // which it is not once a league is in.
              <LeagueImportButton
                hostAttribute="table-toolbar-actions"
                yahooSync={doc.yahooSync}
                espnSync={doc.espnSync}
                onPressed={openSyncDialog}
              />
            }
          />
        </div>

        {showSyncDialog ? (
          <LeagueSyncDialog onClosed={() => setShowSyncDialog(false)}>
            <LeagueSync
              lastSync={doc.yahooSync}
              openOnYahoo={backFromYahoo}
              lastEspnLeagueId={doc.lastEspnLeagueId}
              lastEspnSyncedAt={doc.espnSync?.syncedAt ?? null}
              lastEspnLeagueName={doc.espnSync?.leagueName ?? null}
              onYahooSynced={applyYahooSettings}
              onEspnSynced={applyEspnSettings}
              onDisconnected={disconnectLeague}
            />
          </LeagueSyncDialog>
        ) : null}

        {showFullSeasonDialog ? (
          <FullSeasonDialog
            onConfirm={applyFullSeason}
            onCancelled={() => setShowFullSeasonDialog(false)}
          />
        ) : null}

        {showShareDialog && projectionId ? (
          <ShareDialog
            projectionId={projectionId}
            players={sharedPlayers}
            onPublished={onShared}
            onClosed={() => setShowShareDialog(false)}
          />
        ) : null}
      </div>
    </app-draft-projection>
  );

  function openSyncDialog() {
    setShowSyncDialog(true);
  }

  function openFullSeasonDialog() {
    setShowFullSeasonDialog(true);
  }
}

/**
 * The name being edited, drawn while the rename is open: Angular's `#renameInput`, with `[value]`
 * written as the field is created and whenever the value changes, and focused with its text
 * selected when the rename opens. Selected, not merely focused: a rename always starts from the
 * name that is already there, and on a fresh copy ("Copy of My league") that name is the one thing
 * the user is here to replace. Typing then replaces it instead of appending to it.
 */
function RenameField({
  value,
  disabled,
  onInput,
  onSave,
  onCancel,
}: {
  readonly value: string;
  readonly disabled: boolean;
  readonly onInput: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}) {
  const field = useBoundValue<HTMLInputElement>(value);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, [field]);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      onSave();
    } else if (event.key === 'Escape') {
      onCancel();
    }
  };
  return (
    <input
      ref={field}
      className={cx('rename-input')}
      type="text"
      maxLength={100}
      disabled={disabled}
      onChange={onInput}
      onKeyDown={onKeyDown}
      aria-label="Projection name"
    />
  );
}

/**
 * Strips the rename intent out of the history entry this page is sitting on. A location's state is
 * restored with the entry on a reload, so without this a copy opened ready to be renamed would
 * reopen the rename on every refresh of that URL and on every press of Back onto it. The entry
 * keeps what React Router keeps on it (its key and place), as Angular's `replaceState` keeps the
 * address.
 */
function consumeRenameIntent(renameOnOpen: boolean): void {
  if (renameOnOpen) {
    const entry: unknown = window.history.state;
    window.history.replaceState(
      typeof entry === 'object' && entry !== null ? { ...entry, usr: null } : null,
      '',
    );
  }
}

/** Whether a projection has a public link: a 404 is the normal answer for most, not a failure. */
async function checkShared(id: string, saves: Saves): Promise<boolean> {
  let shared: boolean;
  try {
    await getShare(id);
    shared = true;
  } catch (error: unknown) {
    if (error instanceof HttpError && error.status === 404) {
      shared = false;
    } else {
      throw error;
    }
  }
  saves.isShared = shared;
  return shared;
}

function draftLinkLabelOf(draft: ProjectionState['draft']): string {
  if (!draft) {
    return 'Draft Mode';
  }
  return draft.finishedAt ? 'View draft' : 'Resume draft';
}

function isDefaultPositions(
  pool: readonly Player[],
  playerId: number,
  positions: readonly SkaterPosition[],
): boolean {
  const reported = pool.find((player) => player.id === playerId);
  return (
    reported?.type === 'skater' &&
    reported.positions.size === positions.length &&
    positions.every((position) => reported.positions.has(position))
  );
}
