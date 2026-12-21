import { skipToken, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { CreateProjectionRequest } from '../../../src/app/api/models/create-projection-request';
import type { ModelBoardResponse } from '../../../src/app/api/models/model-board-response';
import type { SeededProjectionResponse } from '../../../src/app/api/models/seeded-projection-response';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_SCORING_COLUMNS,
  DEFAULT_STAT_WEIGHTS,
  DEFAULT_UTILITY_COLUMNS,
} from '../../../src/app/draft-projection/projection-defaults';
import {
  DEFAULT_DECIMAL_SETTINGS,
  type DecimalStatKey,
} from '../../../src/app/draft-projection/projection-settings-section/model';
import { readableDecimalSettings } from '../../../src/app/draft-projection/projection-settings-section/model-decimals';
import { MODEL_SOURCES } from '../../../src/app/models/ai-projection';
import type { Player } from '../../../src/app/models/player.model';
import type {
  ActiveColumns,
  GoalieScoringStats,
  GoalieStats,
  PlayerScore,
  Projection,
  ScoringType,
  SkaterScoringStats,
  SkaterStats,
} from '../../../src/app/models/projection.model';
import {
  GOALIE_SCORING_STAT_KEYS,
  type ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
} from '../../../src/app/models/stat-key.model';
import { ProjectionCalculation } from '../../../src/app/services/projection-calculation';
import { ProjectionRanking } from '../../../src/app/services/projection-ranking';
import type { ProjectionState } from '../../../src/app/services/projection-serializer';
import { ProjectionSerializer } from '../../../src/app/services/projection-serializer-core';
import type { LeagueSettings } from '../../../src/app/shared/league-settings/league-settings';
import { ownLine, squaredWithPool } from '../../../src/app/shared/pool-line';
import { useAiProjectionAccess } from '../../account/ai-projection-access';
import type { BoardCache } from '../../projections/board-cache';
import { getPlayers } from '../../projections/projection-api';
import {
  getPlayerSlice,
  getRookieIds,
  type ModelLines,
  modelBoard,
  seed,
} from '../../projections/projection-model-api';
import { moduleClasses } from '../class-names';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { hasHeadshots } from '../player-headshot/player-headshot';
import { PlayerRow } from '../player-projections-table/player-row/player-row';
import { ProjectionsTableHeader } from '../projections-table-header/projections-table-header';
import { useTableScroll } from '../table-scroll/table-scroll';
import styles from './starting-point-preview.module.css';

const cx = moduleClasses(styles);

/** The model code the preview runs, one of each, as Angular's root injector holds them. */
const serializer = new ProjectionSerializer();
const ranking = new ProjectionRanking(new ProjectionCalculation());

/** A starting point the server derives on its own, from nothing the user has to supply. */
export type PresetSource = NonNullable<CreateProjectionRequest['source']>;

/**
 * What is being previewed: one of the presets, or a board the user can already open — one of
 * their own, or one imported from a share link.
 */
export type PreviewSource =
  | { readonly kind: 'preset'; readonly preset: PresetSource }
  | { readonly kind: 'board'; readonly id: string };

/**
 * How many rows the preview shows. Enough to see what the editor opens as — the columns, the
 * order, whether the numbers are real or zeroed — without turning the page into the editor.
 */
const PREVIEW_ROWS = 5;

/**
 * How much of last season's pool the 'Last season' and 'From scratch' previews download to fill
 * those rows: a few kilobytes rather than the half-megabyte the editor needs. Their five rows are
 * ranked within this slice, so they are the board's top five only as far as the slice holds
 * everyone who would outscore them — the BFF serves skaters by points and goalies by wins, while
 * the default weights score hits and blocks too.
 *
 * <p>The AI preset's free teaser names its rows out of the same slice.
 */
const PREVIEW_FETCH_LIMITS = { skaters: 25, goalies: 10 };

/**
 * The model lines a free account's AI preview asks for: the top skaters, as many as the BFF
 * serves without a subscription, and as few goalies as it accepts (it refuses a limit of 0).
 * The free teaser ranks skaters only, so no goalie line is drawn.
 */
const FREE_MODEL_SEED_LIMITS = { skaterLimit: PREVIEW_FETCH_LIMITS.skaters, goalieLimit: 1 };

/**
 * What the preview scores and draws with. A preset's is the same for everyone, since a new
 * projection opens on the defaults; a board's is its own, since that is what it opens with.
 */
type PreviewSettings = Pick<
  ProjectionState,
  | 'scoringType'
  | 'statWeights'
  | 'activeScoringColumns'
  | 'activeUtilityColumns'
  | 'decimalSettings'
  | 'useDefaultDecimals'
  | 'leagueSize'
  | 'rosterSlots'
  | 'minGoalieGames'
>;

/** Exactly what a projection created from a preset opens with. */
const DEFAULT_PREVIEW_SETTINGS: PreviewSettings = {
  scoringType: 'points',
  statWeights: DEFAULT_STAT_WEIGHTS,
  // The goalie columns included, so they read as the editor's empty cells rather than being
  // quietly left out of the preview.
  activeScoringColumns: new Set(DEFAULT_SCORING_COLUMNS),
  activeUtilityColumns: new Set(DEFAULT_UTILITY_COLUMNS),
  decimalSettings: DEFAULT_DECIMAL_SETTINGS,
  useDefaultDecimals: true,
  leagueSize: DEFAULT_LEAGUE_SIZE,
  rosterSlots: DEFAULT_ROSTER_SLOTS,
  minGoalieGames: DEFAULT_MIN_GOALIE_GAMES,
};

/** One preview row, in the shapes the editor's own table components expect. */
export interface PreviewRow {
  readonly rank: number;
  readonly player: Player;
  readonly projection: Projection;
  readonly score: PlayerScore;
  readonly rookie: boolean;
  readonly belowMinGames: boolean;
}

/** A player with the value the preview's settings give them. */
interface ScoredPlayer {
  player: Player;
  /** The line it was scored on — the model's under the AI preset, its own otherwise. */
  projection: Projection;
  score: PlayerScore;
  qualified: boolean;
}

const ZERO_SCORE: PlayerScore = { fantasyPoints: 0, zScore: 0 };

/** The row 'From scratch' gives a player: their own seat on the board, with nothing in it. */
function zeroedProjection(player: Player): Projection {
  return player.type === 'skater'
    ? { type: 'skater', playerId: player.id, stats: ZEROED_SKATER_STATS }
    : { type: 'goalie', playerId: player.id, stats: ZEROED_GOALIE_STATS };
}

/** What 'From scratch' gives every player. Read-only rows, so one instance serves them all. */
const ZEROED_SKATER_STATS: SkaterStats = {
  utility: { gp: 0, toiPerGame: 0 },
  scoring: Object.fromEntries(
    SKATER_SCORING_STAT_KEYS.map((key) => [key, 0]),
  ) as SkaterScoringStats,
};

const ZEROED_GOALIE_STATS: GoalieStats = {
  utility: { gp: 0 },
  scoring: Object.fromEntries(
    GOALIE_SCORING_STAT_KEYS.map((key) => [key, 0]),
  ) as GoalieScoringStats,
};

const NO_PLAYERS: readonly Player[] = [];

/** How an AI preset is previewed for this account; see `useStartingPointPreview`. */
type ModelPreview = 'board' | 'teaser' | 'pending' | undefined;

export interface StartingPointPreviewProps {
  /** What to draw. Null while the page has nothing picked, which draws the note and no table. */
  readonly source: PreviewSource | null;
  /**
   * What to say instead of the table when there is nothing to draw. The pages know which pick
   * failed and what it would have meant, so the sentence is theirs; without one the preview
   * falls back to saying only that it is unavailable.
   */
  readonly fallbackNote?: string | null;
  /**
   * The league to score the preview by, when the page hosting it lets that be chosen. It stands
   * in for whatever the picked starting point would open with, and makes the weight row editable:
   * the preview is where someone sees what a weight does to the order.
   */
  readonly leagueSettings?: LeagueSettings | null;
  /** A weight typed into the preview's weight row. Only ever called under `leagueSettings`. */
  readonly onStatWeightsChange?: (statWeights: Record<ScoringStatKey, number>) => void;
  /**
   * The page's board cache, which Angular's preview injected from the page's own `providers`.
   * Sharing the page's cache is what keeps previewing a board and then acting on it to one
   * download.
   */
  readonly boardCache: BoardCache;
}

/**
 * What the preview holds after a render: what Angular's `StartingPointPreviewComponent` exposes
 * to its template, read by the view below and by the specs as Angular's read the component.
 */
export interface StartingPointPreviewModel {
  readonly fallbackNote: string | null;
  readonly leagueSettings: LeagueSettings | null;
  readonly onStatWeightsChange?: (statWeights: Record<ScoringStatKey, number>) => void;
  /** Whether one of the AI presets is picked, which is what the model fetch and the note follow. */
  readonly isModelPreset: boolean;
  readonly previewActiveColumns: ActiveColumns;
  readonly previewScoringType: ScoringType;
  readonly previewStatWeights: Record<ScoringStatKey, number>;
  /** The league the weights were imported from, which holds them in the weight row. */
  readonly lockedBy: string | null;
  readonly previewDecimalSettings: Record<DecimalStatKey, number>;
  /** Whatever the picked starting point has to download before the preview can be drawn. */
  readonly isLoading: boolean;
  readonly hasFailed: boolean;
  readonly showHeadshots: boolean;
  readonly previewRows: readonly PreviewRow[];
}

/**
 * The state of Angular's `StartingPointPreviewComponent`, its resources as queries. Every fetch
 * here is decoration: a slow or failed read model must not stop the page it sits on, so nothing
 * it does is on the way of the button below it. Each is read afresh whenever the preview is drawn
 * (`gcTime: 0`), as each `rxResource` was when the component was created.
 */
export function useStartingPointPreview({
  source,
  fallbackNote = null,
  leagueSettings = null,
  onStatWeightsChange,
  boardCache,
}: StartingPointPreviewProps): StartingPointPreviewModel {
  const aiAccess = useAiProjectionAccess();

  /** Whether a board is what is picked, which is what the preview downloads a whole pool for. */
  const isBoard = source?.kind === 'board';

  /**
   * Which of the model's lines the picked preset is seeded from — the whole season or the rest
   * of the one under way — or null under any other starting point. What the model fetches and
   * the note follow: the two AI presets are the same board at two lengths.
   */
  const modelLines: ModelLines | null =
    source?.kind === 'preset' && MODEL_SOURCES.includes(source.preset)
      ? (source.preset as ModelLines)
      : null;
  const isModelPreset = modelLines !== null;

  /**
   * How an AI preset is previewed for this account: from the whole board Create would write
   * ('board'), from the free teaser ('teaser'), or not yet, while the entitlement is on its way.
   * Undefined when no AI preset is picked.
   */
  let modelPreview: ModelPreview;
  if (!isModelPreset) {
    modelPreview = undefined;
  } else if (aiAccess.readsWholeBoard === null) {
    modelPreview = 'pending';
  } else {
    modelPreview = aiAccess.readsWholeBoard ? 'board' : 'teaser';
  }

  /** Whether the preview ranks the whole pool: a board's, or the AI preset's for a subscriber. */
  const ranksWholePool = isBoard || modelPreview === 'board';

  /**
   * The top of the pool, for a preset's preview. Only the top, since only five rows are drawn —
   * and the goalies come with the skaters because one of those rows can be a goalie.
   */
  const topOfPool = useQuery({
    queryKey: ['starting-point-preview', 'top-of-pool'],
    queryFn: () => getPlayerSlice(PREVIEW_FETCH_LIMITS),
    gcTime: 0,
  });

  /**
   * The picked board: its rows and its settings, so it is previewed as the editor will open it
   * rather than described in a sentence.
   */
  const boardId = source?.kind === 'board' ? source.id : null;
  const boardQuery = useQuery({
    queryKey: ['starting-point-preview', 'board', boardId],
    queryFn: boardId === null ? skipToken : () => boardCache.load(boardId),
    gcTime: 0,
  });

  /**
   * The whole pool, fetched only once a board is picked, or the AI preset by an account that
   * reads the whole of it. The other presets get by on the top of the pool, but these rows are
   * the top of a whole board and can be anyone on it — a player outside that slice would have no
   * name to put beside their numbers. Downloaded once, however often the picked kind leaves the
   * boards and comes back: never stale while the preview is drawn, which is how long Angular's
   * component held it.
   */
  const boardPool = useQuery({
    queryKey: ['starting-point-preview', 'whole-pool'],
    queryFn: ranksWholePool ? getPlayers : skipToken,
    gcTime: 0,
    staleTime: Infinity,
  });

  /** The rookie markers the editor's rows draw. Null means "couldn't tell", so nothing is marked. */
  const rookieIdsQuery = useQuery({
    queryKey: ['starting-point-preview', 'rookies'],
    queryFn: getRookieIds,
    gcTime: 0,
  });

  /**
   * The free teaser's model lines, fetched only once the AI preset is picked by an account
   * without the whole board, and only the top of them. `FREE_MODEL_SEED_LIMITS` is what makes
   * this free: the BFF serves a request this narrow to an account without premium, so widening it
   * here would take the preview away from everyone who has not paid. Keyed by which lines, so
   * flipping between the two AI presets asks for the other's rows.
   */
  const teaserLines = modelPreview === 'teaser' ? modelLines : null;
  const modelSeedQuery = useQuery({
    queryKey: ['starting-point-preview', 'seed', teaserLines],
    queryFn:
      teaserLines === null
        ? skipToken
        : () => seed({ ...FREE_MODEL_SEED_LIMITS, source: teaserLines }),
    gcTime: 0,
  });

  /**
   * Every row a projection created from the AI preset would be written with, for an account that
   * reads the whole board. Fetched afresh each time the preset is picked, never kept, since
   * Create reads the model and the pool afresh too: a pick away changes the key, which lets the
   * request go as Angular's resource unsubscribing from it did.
   */
  const boardLines = modelPreview === 'board' ? modelLines : null;
  const modelBoardQuery = useQuery({
    queryKey: ['starting-point-preview', 'model-board', boardLines],
    queryFn: boardLines === null ? skipToken : ({ signal }) => modelBoard(boardLines, signal),
    gcTime: 0,
  });

  // What Angular reads through `hasValue()`: nothing, rather than a value, once a read failed.
  const board = boardQuery.isError ? undefined : boardQuery.data;
  const modelBoardRows = modelBoardQuery.isError ? undefined : modelBoardQuery.data;
  const seeded = modelSeedQuery.data;
  const rookieIds = (!rookieIdsQuery.isError && rookieIdsQuery.data) || null;

  /** The picked board as the editor would open it. Null while a preset is picked, or on its way. */
  const boardState = useMemo(
    () => (board ? serializer.fromProjectionData(board.data) : null),
    [board],
  );

  /**
   * What the preview scores and draws with: the picked board's settings, or the defaults — with
   * the league the page chose laid over them, if it chose one.
   */
  const previewSettings = useMemo<PreviewSettings>(() => {
    const opened = boardState ?? DEFAULT_PREVIEW_SETTINGS;
    return leagueSettings ? { ...opened, ...leagueSettings } : opened;
  }, [boardState, leagueSettings]);

  const previewActiveColumns = useMemo<ActiveColumns>(
    () => ({
      scoring: previewSettings.activeScoringColumns,
      utility: previewSettings.activeUtilityColumns,
    }),
    [previewSettings],
  );

  /**
   * Who the preview can name: the whole pool where it ranks a whole board, the top of it for the
   * other presets and the free teaser.
   */
  const players = ranksWholePool ? boardPool : topOfPool;
  const previewPool = (!players.isError && players.data) || NO_PLAYERS;

  /**
   * The lines the preview ranks. Every player's own stats, except under the AI preset, where
   * they are the board Create would write (or the free teaser's model lines), and under a board,
   * where they are the board's own.
   */
  const hasSource = source !== null;
  const previewProjections = useMemo<Projection[]>(() => {
    if (!hasSource) {
      // Nothing picked. Last season's numbers under a card nobody chose would be a preview of a
      // board that is not on offer.
      return [];
    }
    // Squared with the pool the rows are drawn from, as the editor squares them when it opens, so
    // a line of the other kind of player is neither ranked nor drawn.
    const byId = new Map(previewPool.map((player) => [player.id, player]));
    if (isBoard) {
      // The board whole, not the slice of it this page holds names for: ranked whole, its top
      // five are its own top five, and in category scoring the z-scores are the board's too.
      return (boardState?.playerProjections ?? []).map((projection) =>
        squaredWithPool(projection, byId.get(projection.playerId)),
      );
    }
    switch (modelPreview) {
      case 'board':
        return modelBoardProjections(modelBoardRows, byId);
      case 'teaser':
        return teaserProjections(seeded, byId);
      case 'pending':
        return [];
    }
    return previewPool.map((player) => ownLine(player));
  }, [hasSource, previewPool, isBoard, boardState, modelPreview, modelBoardRows, seeded]);

  /**
   * The model's lines are fractional, and at the defaults every one of them would be printed as
   * a whole number — the preview of the AI projection would look exactly like the preview of last
   * season's stats. The rows decide, so a preset of whole numbers is untouched.
   */
  const previewDecimalSettings = useMemo(
    () =>
      readableDecimalSettings(
        previewProjections,
        previewSettings.decimalSettings,
        previewSettings.useDefaultDecimals,
      ),
    [previewProjections, previewSettings],
  );

  /** Every player, scored and ordered exactly as the editor scores and orders them. */
  const rankedPlayers = useMemo<ScoredPlayer[]>(() => {
    if (!previewPool.length || !previewProjections.length) {
      return [];
    }
    const byId = new Map(previewPool.map((player) => [player.id, player]));
    return ranking
      .rankOverall({
        projections: previewProjections,
        scoringType: previewSettings.scoringType,
        statWeights: previewSettings.statWeights,
        activeScoringColumns: previewSettings.activeScoringColumns,
        leagueSize: previewSettings.leagueSize,
        rosterSlots: previewSettings.rosterSlots,
        minGoalieGames: previewSettings.minGoalieGames,
        // What the rows are printed with, so the total column adds up to the numbers beside it.
        decimalSettings: previewDecimalSettings,
      })
      .map((scored) => ({
        player: byId.get(scored.projection.playerId),
        projection: scored.projection,
        score: scored.score,
        qualified: scored.qualified,
      }))
      .filter((row): row is ScoredPlayer => !!row.player);
  }, [previewPool, previewProjections, previewSettings, previewDecimalSettings]);

  /**
   * Whether the rows draw headshots at all, asked of the pool rather than the five rows: the
   * editor this previews decides over its whole pool, and five players who happen to lack a
   * picture must not make the preview look different from the board it opens.
   */
  const showHeadshots = useMemo(() => hasHeadshots(previewPool), [previewPool]);

  // 'From scratch' is the same players in the same rows, just emptied — which is the whole point
  // of showing it: the board doesn't change, only the numbers on it.
  const zeroed = source?.kind === 'preset' && source.preset === 'blank';
  const previewRows = useMemo<PreviewRow[]>(
    () =>
      // The top of the board as the ranking leaves it. A goalie used to be lifted into the last
      // seat whenever the ranking hadn't put one there, so the goalie columns had something in
      // them — but that row was never the board's fifth-best player, and under the AI preset
      // there is not always a goalie to lift. The preview shows the top five, whoever they are.
      rankedPlayers
        .slice(0, PREVIEW_ROWS)
        .map(({ player, projection, score, qualified }, index) => ({
          // Numbered by their place in the preview, which is also their place on the board.
          rank: index + 1,
          player,
          projection: zeroed ? zeroedProjection(player) : projection,
          score: zeroed ? ZERO_SCORE : score,
          rookie: rookieIds?.has(player.id) ?? false,
          // The editor marks a goalie projected for fewer games than the league minimum, which is
          // why it ranks last — a category-league rule, so `qualified` only says no on a board
          // scored that way. From scratch nobody is projected for anything yet.
          belowMinGames: !zeroed && player.type === 'goalie' && !qualified,
        })),
    [rankedPlayers, zeroed, rookieIds],
  );

  let isLoading: boolean;
  switch (modelPreview) {
    case 'pending':
      isLoading = true;
      break;
    case 'board':
      isLoading = modelBoardQuery.isFetching || boardPool.isFetching;
      break;
    case 'teaser':
      // A failed seed keeps the spinner, as Angular's page did: its rows read the failed
      // resource's value, which throws, and the template stayed as it was last drawn. Kept for
      // parity (docs/REACT-MIGRATION.md, "Quirks kept for parity").
      isLoading = topOfPool.isFetching || modelSeedQuery.isFetching || modelSeedQuery.isError;
      break;
    default:
      isLoading = isBoard ? boardQuery.isFetching || boardPool.isFetching : topOfPool.isFetching;
  }

  let hasFailed: boolean;
  if (isBoard) {
    hasFailed = boardQuery.isError || boardPool.isError;
  } else if (modelPreview === 'board') {
    hasFailed = modelBoardQuery.isError || boardPool.isError;
  } else {
    hasFailed = topOfPool.isError;
  }

  return {
    fallbackNote,
    leagueSettings,
    onStatWeightsChange,
    isModelPreset,
    previewActiveColumns,
    previewScoringType: previewSettings.scoringType,
    previewStatWeights: previewSettings.statWeights,
    lockedBy: leagueSettings?.yahooSync?.leagueName ?? leagueSettings?.espnSync?.leagueName ?? null,
    previewDecimalSettings,
    isLoading,
    hasFailed,
    showHeadshots,
    previewRows,
  };
}

/**
 * The AI preset for an account that reads the whole board: every row Create would write, opened
 * exactly as the editor opens them — the rows whose player the pool holds, squared with it — so
 * the ranking is the editor's ranking, in category scoring too, where every z-score depends on
 * who else is on the board.
 */
function modelBoardProjections(
  board: ModelBoardResponse | undefined,
  byId: Map<number, Player>,
): Projection[] {
  if (!board) {
    // Still loading, or the fetch failed. The view says so rather than showing the board this
    // preset would not produce.
    return [];
  }
  return board.players
    .filter((row) => byId.has(row.playerId))
    .map((row) => squaredWithPool(serializer.toProjection(row), byId.get(row.playerId)));
}

/**
 * The AI preset's free teaser: the model's top skaters, ranked among themselves. Skaters only
 * (Alexander's call, 2026-09-24), and ranked out of a slice of the board, so the numbers beside
 * these rows are their rank among the previewed skaters, not a promise of where the board will
 * put them.
 */
function teaserProjections(
  seeded: SeededProjectionResponse | undefined,
  byId: Map<number, Player>,
): Projection[] {
  if (!seeded) {
    return [];
  }
  // Only the players whose identity this page holds: it fetches the top of the pool, not the
  // pool, so a model line for anyone further down has no name to put beside it.
  return seeded.players
    .filter((player) => byId.has(player.playerId))
    .map((player) => squaredWithPool(serializer.toProjection(player), byId.get(player.playerId)))
    .filter((projection) => projection.type === 'skater');
}

/**
 * A starting point is previewed out of the board it would open: that board's own top rows, in its
 * own columns, with the numbers it would be scored with. What cannot be drawn keeps the slot
 * filled with a line rather than letting the page jump by the height of a table whenever the
 * picked card changes.
 */
export function StartingPointPreviewView({
  preview,
}: {
  readonly preview: StartingPointPreviewModel;
}) {
  // Angular's `appTableScroll`, on the wrapper while the table is drawn.
  const [wrapper, setWrapper] = useState<HTMLDivElement | null>(null);
  useTableScroll(wrapper, 'Preview');

  let body;
  if (preview.isLoading) {
    body = (
      <p className={cx('preview-note')}>
        <LoadingIndicator variant="inline" label="Loading preview" />
      </p>
    );
  } else if (preview.hasFailed || !preview.previewRows.length) {
    body = (
      <p className={cx('preview-note')}>
        {preview.fallbackNote ?? 'Preview unavailable right now.'}
      </p>
    );
  } else {
    body = (
      <>
        {/* The editor's own header and rows, read-only: the preview is the table it previews, not
            a drawing of it. */}
        <div className={cx('preview-card')}>
          <div className={cx('table-scroll')}>
            <div className={cx('table-wrapper table-wrapper--compact-identity')} ref={setWrapper}>
              <table>
                <ProjectionsTableHeader
                  activeColumns={preview.previewActiveColumns}
                  scoringType={preview.previewScoringType}
                  statWeights={preview.previewStatWeights}
                  onStatWeightsChange={preview.onStatWeightsChange}
                  editableWeights={!!preview.leagueSettings}
                  lockedBy={preview.lockedBy}
                  decimalSettings={preview.previewDecimalSettings}
                  sortColumn="summary"
                  sortDirection="desc"
                  readonly={true}
                  sortable={false}
                  showWeights={true}
                />
                <tbody>
                  {preview.previewRows.map((row) => (
                    <PlayerRow
                      key={row.projection.playerId}
                      positionRank={row.rank}
                      totalRank={null}
                      projection={row.projection}
                      playerScore={row.score}
                      player={row.player}
                      showHeadshot={preview.showHeadshots}
                      rookie={row.rookie}
                      belowMinGames={row.belowMinGames}
                      activeColumns={preview.previewActiveColumns}
                      scoringType={preview.previewScoringType}
                      decimalSettings={preview.previewDecimalSettings}
                      readonly={true}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        {/* The credit MoneyPuck's terms require, which has to sit somewhere the numbers are. It
            names the source and nothing about the method: the model's window, weights and
            adjustments change from version to version, and a line here that described one of
            them was true only until the next one shipped. That is also why it no longer says
            what kind of number a row is: it called each row the player's expected season, which
            leaders finish above, and from projection-service marcel-v88 the rows are lifted
            toward what each rank of a season takes, so the leader's row is meant to read like a
            leader. */}
        {preview.isModelPreset ? (
          <p className={cx('preview-note')}>
            The AI projection uses advanced stats from MoneyPuck. Data © MoneyPuck.com.
          </p>
        ) : null}
      </>
    );
  }

  return <app-starting-point-preview>{body}</app-starting-point-preview>;
}

/**
 * The top of whatever board a starting point would open: the editor's own header and rows,
 * read-only. Angular's `StartingPointPreviewComponent`, shown by the new-projection page so the
 * pick is made against the board itself rather than its name.
 */
export function StartingPointPreview(props: StartingPointPreviewProps) {
  const preview = useStartingPointPreview(props);
  return <StartingPointPreviewView preview={preview} />;
}
