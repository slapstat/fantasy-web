import { skipToken, useQuery } from '@tanstack/react-query';
import {
  type ChangeEvent,
  type FocusEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { CreateProjectionRequest } from '../../../src/app/api/models/create-projection-request';
import type { ProjectionData } from '../../../src/app/api/models/projection-data';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import { createDefaultProjectionState } from '../../../src/app/draft-projection/projection-defaults';
import { MODEL_SOURCES } from '../../../src/app/models/ai-projection';
import {
  isFollowedBoard,
  isOwnBoard,
  SOURCE_KINDS,
  type SourceKind,
  type SourceKindOption,
} from '../../../src/app/models/source-kind';
import type { ScoringStatKey } from '../../../src/app/models/stat-key.model';
import { freeProjectionName } from '../../../src/app/services/projection-name';
import { ProjectionSerializer } from '../../../src/app/services/projection-serializer-core';
import { StatInfo } from '../../../src/app/services/stat-info';
import {
  type LeagueSettings,
  leagueSettingsOf,
  NO_PAGE_LEAGUES,
  type PageLeagues,
  pageLeagueFor,
  withPageLeague,
} from '../../../src/app/shared/league-settings/league-settings';
import { useAiProjectionAccess } from '../../account/ai-projection-access';
import { HttpError } from '../../http/http-error';
import { isPremiumRefusal, PREMIUM_REFUSED_MESSAGE } from '../../http/premium-refused';
import { BoardCache } from '../../projections/board-cache';
import { createProjection, listEditable, projectionKeys } from '../../projections/projection-api';
import { useRestOfSeason } from '../../projections/rest-of-season';
import { analytics } from '../../reporting/reporting';
import { useAlive } from '../../shared/alive';
import { useLinkedState } from '../../shared/linked-state';
import type { PreviewSource } from '../../shared/starting-point-preview/starting-point-preview';
import { notifications } from '../../shared/toast/notifications';

/** The model code the page runs, one of each, as Angular's root injector holds them. */
const serializer = new ProjectionSerializer();
const statInfo = new StatInfo();
const isRateStat = (key: ScoringStatKey) => statInfo.isRateStat(key);

/**
 * What the projection opens with: a preset everybody has, or a copy of a board the user can
 * already open — one of their own, or one imported from someone's share link.
 *
 * <p>One value, not a group plus a preset plus a copy id. Split in three, two answers were held
 * at once and the visible group decided which of them the Create button used, so a copy picked
 * under one heading was discarded without a word by creating under another.
 */
export type StartingPoint =
  | { readonly kind: 'preset'; readonly source: NonNullable<CreateProjectionRequest['source']> }
  /**
   * A copy of a board. `id` is null only while the copy card is down and there is no board to
   * copy yet: the card is still the answer to "what kind", so it stays picked, but Create waits.
   */
  | { readonly kind: 'copy'; readonly id: string | null };

/** A starting point the server can derive on its own, from nothing the user has to supply. */
export interface CreatePreset {
  readonly name: string;
  readonly source: NonNullable<CreateProjectionRequest['source']>;
  /**
   * Sold as part of Premium. It marks the card and nothing else — `showsPremiumBadge` keeps the
   * mark out of a build that has no way to charge for it.
   */
  readonly premium?: boolean;
}

/**
 * Every preset this page knows of, in the order its cards are drawn. What it offers is
 * `offeredPresets` of these — see below.
 */
export const CREATE_PRESETS: readonly CreatePreset[] = [
  { name: "Last Season's Stats", source: 'default' },
  { name: 'AI Projection', source: 'model', premium: true },
  { name: 'AI Rest of Season', source: 'rest_of_season', premium: true },
  { name: 'From Scratch', source: 'blank' },
];

/**
 * The preset a link asked the page to open on, as `?start=<source>`, or null for anything that
 * is not one. The home page's AI projection card links here with `start=model`, so its button
 * lands on the card it named rather than on the default with the right one a click away.
 */
export function requestedPreset(value: unknown): CreatePreset['source'] | null {
  const preset = CREATE_PRESETS.find((candidate) => candidate.source === value);
  return preset?.source ?? null;
}

/**
 * Everything the new-projection page draws and every press it answers: Angular's
 * `ProjectionCreateComponent`, by its names, its signals read as values and its `set`s as
 * functions.
 */
export interface ProjectionCreateModel {
  readonly isLoading: boolean;
  readonly loadFailure: unknown;
  readonly loadError: boolean;
  readonly isCreating: boolean;

  readonly presets: readonly CreatePreset[];
  readonly sourceKinds: readonly SourceKindOption[];
  readonly sourceKind: SourceKind;
  readonly startingPoint: StartingPoint;
  readonly ownProjections: readonly ProjectionSummaryResponse[];
  readonly followedBoards: readonly ProjectionSummaryResponse[];
  readonly isCopy: boolean;
  readonly isModelPreset: boolean;
  readonly copiedBoard: ProjectionSummaryResponse | null;
  readonly previewSource: PreviewSource | null;
  readonly fallbackNote: string | null;
  readonly leagueSettings: LeagueSettings | null;
  readonly name: string;
  readonly nameTaken: boolean;
  readonly canCreate: boolean;
  /** Whether the starting point picked right now is the one behind the subscription. */
  readonly aiProjectionLocked: boolean;
  /** The page's board cache, which the preview inside it reads the same boards from. */
  readonly boardCache: BoardCache;

  /** Angular's `sourceKind.set`. */
  readonly setSourceKind: (kind: SourceKind) => void;
  /** Angular's `name.set`. */
  readonly setName: (name: string) => void;
  readonly setLeagueSettings: (settings: LeagueSettings) => void;
  readonly setStatWeights: (statWeights: Record<ScoringStatKey, number>) => void;
  readonly onNameInput: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly onNameFocus: (event: FocusEvent<HTMLInputElement>) => void;
  readonly selectPreset: (source: CreatePreset['source']) => void;
  readonly selectCopyFrom: (id: string) => void;
  readonly kindCount: (kind: SourceKind) => number;
  readonly showsPremiumBadge: (preset: CreatePreset) => boolean;
  readonly isPresetLocked: (preset: CreatePreset) => boolean;
  readonly isPreset: (source: CreatePreset['source']) => boolean;
  readonly isCopyOf: (id: string) => boolean;
  readonly sourceLabel: (projection: ProjectionSummaryResponse) => string;
  readonly onUploaded: (projection: ProjectionResponse) => void;
  readonly onFollowed: (projection: ProjectionResponse) => void;
  readonly retryLoad: () => void;
  readonly create: () => void;
}

const NO_PROJECTIONS: readonly ProjectionSummaryResponse[] = [];

/**
 * What the picked card falls back to when the open kind holds nothing to copy. The kind is still
 * the answer to "what does this start from", so it stays open; only Create waits, held back by
 * `hasStartingPoint`.
 */
const NOTHING_TO_COPY: StartingPoint = { kind: 'copy', id: null };

/**
 * The starting point and what it was worked out from: Angular's `startingPoint` linked signal.
 * `deps` is null after a pick by hand, which takes on what it is linked to as it stands once the
 * press has done everything it does: a linked signal takes in a change of what it is linked to
 * before a `set`, so the press that opens a kind and picks a card in it keeps the card, where
 * `useLinkedState` would put the kind's first card over it.
 */
interface Picked {
  readonly deps: readonly unknown[] | null;
  readonly value: StartingPoint;
}

/**
 * The new-projection page (`/projections/new`): Angular's `ProjectionCreateComponent`. The
 * comments on its members say why each is as it is; this keeps their names so the two can be read
 * side by side.
 */
export function useProjectionCreate(): ProjectionCreateModel {
  const navigate = useNavigate();
  const location = useLocation();
  const alive = useAlive();
  const aiAccess = useAiProjectionAccess();
  const restOfSeason = useRestOfSeason();

  // Shared with the preview inside this page, so picking a board and then creating from it
  // downloads it once. One per visit, so a board edited in the editor comes back changed.
  const [boardCache] = useState(() => new BoardCache());

  // Only the boards themselves are needed here: the player rows of a new projection are filled in
  // server-side from `source`, so this page does not download every player just to upload them
  // straight back. Both kinds are listed — the user's own projections and the ones they imported
  // from a share link are each a starting point a copy can be made from.
  const dataResource = useQuery({
    queryKey: projectionKeys.editable,
    queryFn: listEditable,
    // Read afresh on each visit, as the resource Angular's component made was.
    gcTime: 0,
    // Every read a new list, as an Angular resource's reload gives: the picked card and the
    // suggested name are linked to the list, and work themselves out again each time it is read.
    structuralSharing: false,
  });
  const projections = dataResource.data ?? NO_PROJECTIONS;

  // Angular's `presets` computed: worked out again only when one of the answers it reads moves.
  // Filtered rather than constant: the BFF decides whether it serves the AI projection, and a row
  // that seeds a projection the server will not fill in is worse than no row. The rest of the
  // season is there only while a season is under way.
  const { offeredPresets } = restOfSeason;
  const presets = useMemo(() => offeredPresets(CREATE_PRESETS), [offeredPresets]);

  /**
   * Which of the three kinds the cards below are showing. Opens on the presets: it is the group
   * that is never empty, and where most projections begin.
   */
  const [sourceKind, setSourceKind] = useState<SourceKind>('preset');

  /** Everything the user owns and could copy: what they built, copied before, or uploaded. */
  const ownProjections = useMemo(() => boardsMatching(projections, isOwnBoard), [projections]);
  /** The boards they follow. A copy of one is a starting point like any other. */
  const followedBoards = useMemo(() => boardsMatching(projections, isFollowedBoard), [projections]);

  /** What the starting point of one kind is linked to: that kind's list, and only that one. */
  const optionsSource = (kind: SourceKind): readonly unknown[] => {
    switch (kind) {
      case 'preset':
        return presets;
      case 'projection':
        return ownProjections;
      case 'following':
        return followedBoards;
    }
  };
  /** Every starting point of one kind, in the order its cards are drawn. */
  const optionsOf = (kind: SourceKind): readonly StartingPoint[] => {
    switch (kind) {
      case 'preset':
        return presets.map((preset) => ({ kind: 'preset', source: preset.source }));
      case 'projection':
        return ownProjections.map((projection) => ({ kind: 'copy', id: projection.id }));
      case 'following':
        return followedBoards.map((board) => ({ kind: 'copy', id: board.id }));
    }
  };

  /**
   * The one answer the page holds, and the card that is checked. The first of the open kind is
   * picked as soon as the kind is, so Create is never a press away from nothing; a pick the user
   * made survives the list reloading for as long as its card is still there.
   */
  const startingPointDeps = [sourceKind, optionsSource(sourceKind)];
  const [picked, setPicked] = useState<Picked>(() => ({
    deps: startingPointDeps,
    value: firstOrKept(optionsOf(sourceKind), undefined),
  }));
  const relinked = picked.deps !== null && !sameDeps(picked.deps, startingPointDeps);
  const startingPoint = relinked ? firstOrKept(optionsOf(sourceKind), picked.value) : picked.value;
  if (picked.deps === null || relinked) {
    setPicked({ deps: startingPointDeps, value: startingPoint });
  }
  const pick = (value: StartingPoint) => setPicked({ deps: null, value });
  const selectPreset = (source: CreatePreset['source']) => pick({ kind: 'preset', source });
  const selectCopyFrom = (id: string) => pick({ kind: 'copy', id });

  // A preset the link asked for is picked once its card is there to pick. Not at once: the AI
  // preset is only offered after the BFF has said it serves the model, and `startingPoint` falls
  // back to the first card whenever the picked one is not among the options, so a pick made
  // before the answer landed would be quietly undone by it. Read once, as Angular reads the
  // route's snapshot; a parameter given twice is an array to Angular, and names no preset. Set
  // while rendering, where Angular's effect runs before the template is checked.
  const [wanted] = useState(() => {
    const asked = new URLSearchParams(location.search).getAll('start');
    return requestedPreset(asked.length === 1 ? asked[0] : undefined);
  });
  const [linkPending, setLinkPending] = useState(wanted !== null);
  if (linkPending && wanted !== null && presets.some((preset) => preset.source === wanted)) {
    setLinkPending(false);
    selectPreset(wanted);
  }

  /** Whether a copy is what is picked, board or not — the preview draws only once one is. */
  const isCopy = startingPoint.kind === 'copy';
  /** Whether one of the AI presets is what the page is showing: the ones Premium is for. */
  const isModelPreset =
    startingPoint.kind === 'preset' && MODEL_SOURCES.includes(startingPoint.source);
  /**
   * The board a copy would be made of, as the list has it, or null when a preset is picked or
   * there is no board to copy yet. Its name is what the preview falls back to when the board
   * itself will not download.
   */
  const copiedId = startingPoint.kind === 'copy' ? startingPoint.id : null;
  const copiedBoard =
    copiedId === null ? null : (projections.find((board) => board.id === copiedId) ?? null);
  /**
   * What the preview draws. A copy card with no board behind it yet has nothing to preview, so
   * it says so rather than drawing the board that was picked before it.
   */
  const previewSource = useMemo<PreviewSource | null>(() => {
    if (startingPoint.kind === 'preset') {
      return { kind: 'preset', preset: startingPoint.source };
    }
    return startingPoint.id === null ? null : { kind: 'board', id: startingPoint.id };
  }, [startingPoint]);
  /**
   * What the preview says when it cannot draw the table. A board that will not download is still
   * a board this page knows the name of, and "an exact copy of X" is the whole of what copying it
   * means — which is more use than the preview's own "unavailable".
   */
  let fallbackNote: string | null = null;
  if (copiedBoard) {
    fallbackNote = `Starts as an exact copy of ${copiedBoard.name}, using its saved numbers.`;
  } else if (isCopy) {
    fallbackNote = 'Nothing to copy yet.';
  }

  /** The league a preset opens with until someone changes it: a new projection's. */
  const [defaultLeague] = useState(() =>
    leagueSettingsOf(createDefaultProjectionState(isRateStat)),
  );

  /**
   * The board a copy would be made of, for the league it opens with. Through the page's cache,
   * which the preview reads the same board from, so picking one is still one download.
   */
  const pickedBoard = useQuery({
    queryKey: ['projection-create', 'picked-board', copiedId],
    queryFn: copiedId === null ? skipToken : () => boardCache.load(copiedId),
    gcTime: 0,
  });
  const pickedBoardValue = pickedBoard.isError ? undefined : pickedBoard.data;

  /**
   * The leagues set on this page — as on the draft picker, and for its reason. A hand edit belongs
   * to what it was made for: a board carries a league of its own, and switching to it and back
   * must neither lose the one set for the presets nor lay that one over it. The presets share
   * one, since they differ only in their numbers. An import belongs to the page: it says which
   * league the user plays in, and that is as true of a copy as of a preset.
   */
  const [changedLeagues, setChangedLeagues] = useState<PageLeagues>(NO_PAGE_LEAGUES);

  /** What the picked starting point opens with, or null while a copied board is on its way. */
  const isPresetPoint = startingPoint.kind === 'preset';
  const openingLeague = useMemo<LeagueSettings | null>(() => {
    if (isPresetPoint) {
      return defaultLeague;
    }
    return copiedId !== null && pickedBoardValue?.id === copiedId
      ? leagueSettingsOf(serializer.fromProjectionData(pickedBoardValue.data))
      : null;
  }, [isPresetPoint, copiedId, pickedBoardValue, defaultLeague]);

  /**
   * The league the projection will be created with: what was set here, or else what the starting
   * point opens with. Set before Create, so the preview is scored the way the user's own league
   * scores rather than by defaults they would have to fix afterwards. Null while a copied board is
   * still on its way, which holds the controls back rather than showing defaults that would jump.
   */
  const pointKey = startingPointKey(startingPoint);
  const leagueSettings = useMemo<LeagueSettings | null>(
    () => pageLeagueFor(changedLeagues, pointKey, openingLeague) ?? openingLeague,
    [changedLeagues, pointKey, openingLeague],
  );

  const setLeagueSettings = (settings: LeagueSettings) => {
    const previous = leagueSettings;
    setChangedLeagues((leagues) => withPageLeague(leagues, pointKey, previous, settings));
  };

  const setStatWeights = (statWeights: Record<ScoringStatKey, number>) => {
    if (leagueSettings) {
      setLeagueSettings({ ...leagueSettings, statWeights });
    }
  };

  // An Angular resource is loading again while it reloads, and the page shows the spinner then.
  const isLoading = dataResource.isFetching;
  const loadFailure = dataResource.isError ? dataResource.error : undefined;
  const loadError = !!loadFailure;
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useLinkedState<string>([projections], () =>
    freeProjectionName(projections.map((projection) => projection.name)),
  );

  /**
   * Whether the name is one the user is already keeping something under. The server refuses it
   * either way (names are unique per user across their own boards and imported ones alike), so
   * this is only about where they find out: on the field they can fix, rather than in a toast
   * after pressing Create.
   *
   * <p>Compared exactly, trimmed, because that is the comparison the server makes. Anything
   * looser would stop a name it would have accepted.
   */
  const typed = name.trim();
  const nameTaken = typed.length > 0 && projections.some((projection) => projection.name === typed);

  /** Whether the answer names something to start from: a preset always does, a copy needs a board. */
  const hasStartingPoint = startingPoint.kind === 'preset' || startingPoint.id !== null;

  const aiProjectionLocked = isModelPreset && aiAccess.locked;

  const canCreate =
    !isCreating &&
    name.trim().length > 0 &&
    !nameTaken &&
    hasStartingPoint &&
    // A locked starting point can be picked and read about, but not created from: the button
    // becomes the way to Premium instead, and this keeps the two from disagreeing.
    !aiProjectionLocked;

  // What an answer reads when it lands, as Angular's subscribers read its signals then: the
  // leagues set and the name typed while the board to copy was on its way.
  const latest = useRef({ changedLeagues, name });
  useLayoutEffect(() => {
    latest.current = { changedLeagues, name };
  });

  // Angular's `reload()`, which does nothing while a read is still out: the one under way stands,
  // rather than being dropped for a new one as TanStack's `refetch` would by default.
  const reload = () => void dataResource.refetch({ cancelRefetch: false });

  const persist = (data: ProjectionData, source?: CreateProjectionRequest['source']) => {
    createProjection({ name: latest.current.name.trim(), data, source }).then(
      (projection) => {
        if (!alive.current) {
          return;
        }
        analytics.capture('projection_created');
        void navigate(`/projections/${encodeURIComponent(projection.id)}`);
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setIsCreating(false);
        // Names are unique per user, and the name is right there to change — so a 409 is
        // something to say on the page rather than a reason to navigate away from it.
        if (error instanceof HttpError && error.status === 409) {
          notifications.error('A projection with that name already exists.');
        } else if (isPremiumRefusal(error)) {
          // Held back by `canCreate`, so this is the two disagreeing: a subscription that lapsed
          // while the page was open, or an entitlement read that never landed.
          notifications.error(PREMIUM_REFUSED_MESSAGE);
        } else {
          // The report behind this toast is all anyone sees of a refusal the page did not expect,
          // so it carries what the BFF answered. FANTASY-WEB-H arrived as the bare sentence, and
          // the 400 behind it had to be dug out of the breadcrumbs.
          notifications.error(
            "Couldn't create the projection. Please try again.",
            refusalContext(error),
          );
        }
      },
    );
  };

  const create = () => {
    if (!canCreate) {
      return;
    }
    setIsCreating(true);

    const point = startingPoint;
    const key = startingPointKey(point);
    if (point.kind === 'copy') {
      if (point.id === null) {
        // Unreachable through the button, which `canCreate` holds back; said for the type.
        setIsCreating(false);
        return;
      }
      boardCache.load(point.id).then(
        (projection) => {
          if (!alive.current) {
            return;
          }
          const changedLeague = pageLeagueFor(
            latest.current.changedLeagues,
            key,
            leagueSettingsOf(serializer.fromProjectionData(projection.data)),
          );
          // An untouched league leaves the copy exact: its saved settings go back as they are.
          persist({
            ...(changedLeague ? withLeague(projection.data, changedLeague) : projection.data),
            draft: undefined,
          });
        },
        () => {
          if (!alive.current) {
            return;
          }
          setIsCreating(false);
          notifications.error("Couldn't load the projection to copy. Please try again.");
        },
      );
      return;
    }

    // No player rows: the server derives them from `source`, out of the same read model this page
    // would otherwise have downloaded and sent straight back (~0.5 MB, and the upload that was
    // failing in production).
    persist(
      serializer.toProjectionData({
        ...createDefaultProjectionState(isRateStat),
        ...pageLeagueFor(changedLeagues, key, defaultLeague),
      }),
      point.source,
    );
  };

  return {
    isLoading,
    loadFailure,
    loadError,
    isCreating,

    presets,
    sourceKinds: SOURCE_KINDS,
    sourceKind,
    startingPoint,
    ownProjections,
    followedBoards,
    isCopy,
    isModelPreset,
    copiedBoard,
    previewSource,
    fallbackNote,
    leagueSettings,
    name,
    nameTaken,
    canCreate,
    aiProjectionLocked,
    boardCache,

    setSourceKind,
    setName,
    setLeagueSettings,
    setStatWeights,
    onNameInput: (event) => setName(event.target.value),
    onNameFocus: (event) => event.target.select(),
    selectPreset,
    selectCopyFrom,
    /**
     * How many starting points a kind holds, shown on its segment so the two kinds not open are
     * still accounted for. The presets are always there, so only the other two can read 0.
     */
    kindCount: (kind) => optionsOf(kind).length,
    /** Whether to mark a preset as Premium. */
    showsPremiumBadge: (preset) => !!preset.premium,
    /**
     * Whether this account would have to subscribe before it could start from a preset. The card
     * stays pickable: picking it previews the top of the model like any other starting point, and
     * puts the pitch for the rest of the board under those rows.
     */
    isPresetLocked: (preset) => !!preset.premium && aiAccess.locked,
    isPreset: (source) => startingPoint.kind === 'preset' && startingPoint.source === source,
    isCopyOf: (id) => startingPoint.kind === 'copy' && startingPoint.id === id,
    /** Whose numbers a row holds, said in the row rather than only by the heading above it. */
    sourceLabel: (projection) => {
      if (projection.origin) {
        return `Following ${projection.origin.authorUsername}`;
      }
      return projection.kind === 'imported' ? 'From a spreadsheet' : 'Your projection';
    },
    /** A spreadsheet upload is the user's own board, so it is picked in their own group. */
    onUploaded: (projection) => {
      setSourceKind('projection');
      selectCopyFrom(projection.id);
      reload();
    },
    /**
     * A board just followed is a starting point, so it arrives already picked: checked before the
     * list that will hold it has been re-read, since `startingPoint` keeps a pick whose card turns
     * up in the reload.
     */
    onFollowed: (projection) => {
      setSourceKind('following');
      selectCopyFrom(projection.id);
      reload();
    },
    // Angular's also asks its preview to reload, which it never finds: the preview is not drawn
    // while the error state is, the only place this is offered.
    retryLoad: reload,
    create,
  };
}

/** The boards one test lets through, most recently updated first. */
function boardsMatching(
  projections: readonly ProjectionSummaryResponse[],
  belongsHere: (projection: ProjectionSummaryResponse) => boolean,
): ProjectionSummaryResponse[] {
  return projections
    .filter(belongsHere)
    .sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

/** Angular's linked computation: the pick kept while its card is still there, else the first. */
function firstOrKept(
  options: readonly StartingPoint[],
  kept: StartingPoint | undefined,
): StartingPoint {
  if (kept && options.some((option) => sameStartingPoint(option, kept))) {
    return kept;
  }
  return options[0] ?? NOTHING_TO_COPY;
}

function sameDeps(previous: readonly unknown[], next: readonly unknown[]): boolean {
  return previous.length === next.length && previous.every((dep, i) => Object.is(dep, next[i]));
}

/** A board's data with a league laid over its settings, read and written the editor's way. */
function withLeague(data: ProjectionData, league: LeagueSettings): ProjectionData {
  return serializer.toProjectionData({
    ...serializer.fromProjectionData(data),
    ...league,
  });
}

/**
 * What a failed create answered, for the report and never the screen: the status, and the code
 * and sentence of the BFF's ErrorDto when the body was one. Undefined for a failure that was not
 * an HTTP answer at all, such as a timeout, which the report names on its own.
 */
function refusalContext(error: unknown): Record<string, unknown> | undefined {
  if (!(error instanceof HttpError)) {
    return undefined;
  }
  const body = error.body as { code?: unknown; message?: unknown } | null | undefined;
  return { status: error.status, code: body?.code, message: body?.message };
}

/** What a league changed on this page is filed under: the presets together, each board apart. */
function startingPointKey(point: StartingPoint): string {
  return point.kind === 'preset' ? 'preset' : `copy:${point.id}`;
}

function sameStartingPoint(first: StartingPoint, second: StartingPoint): boolean {
  if (first.kind === 'preset' && second.kind === 'preset') {
    return first.source === second.source;
  }
  return first.kind === 'copy' && second.kind === 'copy' && first.id === second.id;
}
