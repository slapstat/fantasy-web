import type { DraftSettings } from '../../../src/app/api/models/draft-settings';
import type { DraftState } from '../../../src/app/api/models/draft-state';
import type { LeagueDraftResponse } from '../../../src/app/api/models/league-draft-response';
import type { ProjectionData } from '../../../src/app/api/models/projection-data';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import type { UpdateProjectionData } from '../../../src/app/api/models/update-projection-data';
import { draftRankingInput } from '../../../src/app/draft-mode/draft-ranking';
import type { DraftSlot } from '../../../src/app/draft-mode/draft-snake';
import { DraftPlayerLookup } from '../../../src/app/draft-mode/draft-player-lookup';
import {
  boardFromLeagueDraft,
  type DraftSyncCheck,
  type FollowedLeague,
  hasLeagueTeams,
  isLeagueBoard,
  isLeagueDraft,
  sameBoard,
  seatIsGuess,
  type UnfollowableReason,
  unfollowableReason,
} from '../../../src/app/draft-mode/league-draft-follow';
import type { TierStripEntry } from '../../../src/app/draft-mode/tier-strip';
import {
  createDefaultProjectionState,
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_ROSTER_SLOTS,
} from '../../../src/app/draft-projection/projection-defaults';
import type { Player } from '../../../src/app/models/player.model';
import { applyPositionOverrides } from '../../../src/app/models/position-override';
import { isAllSkaters, SKATER_POSITIONS } from '../../../src/app/models/position.model';
import { type Preset, presetById } from '../../../src/app/models/preset';
import type {
  PositionFilter,
  ScoredProjection,
  StatWeights,
} from '../../../src/app/models/projection.model';
import type { ScoringStatKey } from '../../../src/app/models/stat-key.model';
import { freeNameFrom } from '../../../src/app/services/projection-name';
import type { RankingInput } from '../../../src/app/services/projection-ranking';
import {
  type PositionTiers,
  type TierBadge,
  TIER_POSITIONS,
  type TierPosition,
} from '../../../src/app/services/tier';
import { draftSettingsFromProjection } from '../../../src/app/shared/league-settings/league-settings';
import { HttpError, isNotFound } from '../../http/http-error';
import { isPremiumRefusal, PREMIUM_REFUSED_MESSAGE } from '../../http/premium-refused';
import type { DraftModeCalls } from './draft-mode-api';
import {
  positionFilter,
  ranking,
  rosterRules,
  serializer,
  snake,
  statInfo,
  tierRules,
} from './draft-model';
import type { DraftPickRound } from './draft-picks-panel/draft-picks-panel';
import type { DraftSetupHandle, DraftSetupResult } from './draft-setup/draft-setup';
import { memo, PageSignals } from './page-signals';

const DEFAULT_PAGE_SIZE = 50;
export const FOLLOW_POLL_MS = 5000;

const UNFOLLOWABLE_NOTICE: Record<UnfollowableReason, string> = {
  auction: "Draft Mode can't follow an auction draft.",
  'no-team': "Couldn't find your team in this Yahoo league.",
  'too-few-teams': "Couldn't find the teams in this Yahoo league.",
};

/** Where the page is, as Angular's `ActivatedRoute` and `Router.url` give it at `ngOnInit`. */
export interface DraftModeAddress {
  /** `Router.url`: what a Yahoo connect remembers the page by. */
  readonly url: string;
  readonly preset: string | null;
  readonly board: string | null;
  readonly id: string | null;
}

/** What the page uses of the app: Angular's injected services, as the page model is handed them. */
export interface DraftModeDeps {
  readonly calls: DraftModeCalls;
  /** `Router.navigate`, with `replaceUrl` as `replace`. */
  readonly navigate: (url: string, options?: { readonly replace?: boolean }) => void;
  readonly notifications: {
    notice(message: string): void;
    error(message: string): void;
  };
  readonly capture: (event: 'draft_started' | 'draft_follow_started') => void;
  /**
   * Where a failure nothing on the page answers goes: Sentry, as an error RxJS rethrows from a
   * subscription without an `error` callback reaches it from Angular's page.
   */
  readonly report: (error: unknown) => void;
  /** `YahooConnectReturnService.returnedTo`. */
  readonly returnedTo: (url: string) => boolean;
  /** `environment.tiersEnabled`. */
  readonly tiersEnabled: boolean;
}

/** Draft Mode's league draft polling, stopped by `stopFollowing` and by leaving the page. */
interface FollowRun {
  stopped: boolean;
  inFlight: boolean;
  timer?: ReturnType<typeof setTimeout>;
  interval?: ReturnType<typeof setInterval>;
  shown?: () => void;
}

/**
 * Draft Mode: Angular's `DraftModeComponent` class (`src/app/draft-mode/draft-mode.ts`), member
 * for member, whose comments say what each is for and why. Signals are `PageSignals` cells read
 * by calling them, computeds are functions of them (the costly ones memoised), and the methods are
 * Angular's, in its words. Every reply checks the page is still there, as `takeUntilDestroyed`
 * drops one; leaving the page also stops following the league's draft (`detach`).
 *
 * `use-draft-mode.ts` makes one per visit, draws it again whenever a signal changes, and runs its
 * effects (`runEffects`) after each draw, before the browser paints, as Angular runs a component's
 * effects before it checks the template.
 */
export function createDraftModePage(deps: DraftModeDeps) {
  const { calls, navigate, notifications } = deps;
  const signals = new PageSignals();
  const signal = signals.signal.bind(signals);

  /** Whether the page is on screen: false once left, which drops every reply still on its way. */
  let attached = false;
  let started = false;
  /** The settings, `viewChild(DraftSetupComponent)`, whose own warning the page's Escape asks first. */
  let setupComponent: DraftSetupHandle | null = null;

  const draftId = signal<string | null>(null);
  const draftName = signal<string>('');
  const unsavedPreset = signal<Preset | null>(null);
  const nameIsTheirs = signal<boolean>(false);
  const unsavedBoard = signal<string | null>(null);
  const isNewDraft = () => unsavedPreset() !== null || unsavedBoard() !== null;
  const leagueStartFailed = signal<boolean>(false);
  let leagueStartInFlight = false;

  const isRenaming = signal<boolean>(false);
  const renameValue = signal<string>('');
  const renameSaving = signal<boolean>(false);
  const renameError = signal<string | null>(null);
  const loaded = signal<boolean>(false);
  const saveStatus = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const searchTerm = signal<string>('');
  const selectedPositions = signal<readonly PositionFilter[]>(['ALL']);
  const pageSize = signal<number>(DEFAULT_PAGE_SIZE);
  const showStats = signal<boolean>(true);
  const pageSizeOptions: readonly { label: string; value: number }[] = [
    { label: '50', value: 50 },
    { label: '100', value: 100 },
    { label: '200', value: 200 },
    { label: '300', value: 300 },
    { label: 'All', value: Infinity },
  ];
  const positionFilters: readonly { value: PositionFilter; label: string }[] = [
    { value: 'ALL', label: 'All' },
    { value: 'SKATER', label: 'All skaters' },
    { value: 'C', label: 'C' },
    { value: 'LW', label: 'LW' },
    { value: 'RW', label: 'RW' },
    { value: 'D', label: 'D' },
    { value: 'G', label: 'G' },
  ];

  const draft = signal<DraftState | null>(null);
  const setupOpen = signal<boolean>(false);
  const editingPick = signal<number | null>(null);
  const pendingRemoval = signal<number | null>(null);
  const pendingSyncBreak = signal<(() => void) | null>(null);
  const confirmingFinish = signal<boolean>(false);

  const following = signal<boolean>(false);
  const followLoading = signal<boolean>(false);
  const followNotice = signal<string | null>(null);
  const setupCheck = signal<DraftSyncCheck>({ state: 'idle' });
  /** The settings' league check still waiting for its answer, which a newer one supersedes. */
  let setupCheckRun: { stopped: boolean } | null = null;
  const pendingFollow = signal<LeagueDraftResponse | null>(null);
  const pendingFollowKeepsTeams = () => {
    const league = pendingFollow();
    return !!league && hasLeagueTeams(draft(), league);
  };
  const resumeFollowing = signal<boolean>(false);
  const backFromYahoo = signal<boolean>(false);
  let followRun: FollowRun | null = null;

  const data = signal<ProjectionData | null>(null);
  const league = signal<DraftSettings | null>(null);
  const allPlayers = signal<Player[]>([]);

  const playerMap = memo(
    () => [allPlayers()],
    (players) => new Map(players.map((player) => [player.id, player])),
  );
  /** `DraftPlayerLookupService`, over the same pool: the panels read it from the page. */
  const lookup = memo(
    () => [allPlayers()],
    (players) => new DraftPlayerLookup(players),
  );

  const scoringType = () => league()?.scoringType ?? 'points';
  const statColumns = memo(
    () => [league()],
    (settings) => (settings?.activeScoringColumns ?? []) as ScoringStatKey[],
  );
  const scoreHeading = () => (scoringType() === 'points' ? 'Total Points' : 'Z-Score');
  const statWeights = () => (league()?.statWeights as StatWeights | undefined) ?? null;
  const rosterSlots = () => league()?.rosterSlots ?? DEFAULT_ROSTER_SLOTS;
  const leagueSize = () => league()?.leagueSize ?? DEFAULT_LEAGUE_SIZE;
  const yahooSync = () => league()?.yahooSync ?? null;

  const NO_TEAMS: DraftState['teams'] = [];
  const NO_ORDER: DraftState['order'] = [];
  const NO_PICKS: DraftState['picks'] = [];
  const teams = () => draft()?.teams ?? NO_TEAMS;
  const order = () => draft()?.order ?? NO_ORDER;
  const picks = () => draft()?.picks ?? NO_PICKS;

  const boardReady = () => snake.isValidDraft(draft());
  const phase = (): 'setup' | 'draft' =>
    !boardReady() || setupOpen() || seatRequired() ? 'setup' : 'draft';
  const setupShown = () => phase() === 'setup';
  const setupDismissible = () => boardReady() && !seatRequired();
  const startingFromLeague = () =>
    isNewDraft() && followedLeague() !== null && !leagueStartFailed();

  const teamById = memo(
    () => [teams()],
    (list) => new Map(list.map((team) => [team.id, team])),
  );
  const myTeamId = () => teams().find((team) => team.mine)?.id ?? null;

  const draftedIds = memo(
    () => [picks()],
    (list) => new Set(list.map((pick) => pick.playerId)),
  );
  const myPicks = memo(
    () => [picks(), myTeamId()],
    (list, teamId) => (teamId === null ? [] : snake.picksForTeam(list, teamId)),
  );

  const rankingInput = memo(
    () => [data(), league()],
    (projectionData, settings): RankingInput | null =>
      projectionData && settings ? draftRankingInput(projectionData, settings, serializer) : null,
  );

  const ranked = memo(
    () => [rankingInput()],
    (input): ScoredProjection[] => (input ? ranking.rankOverall(input) : []),
  );

  const availableAtPositions = memo(
    () => [draftedIds(), selectedPositions(), playerMap(), ranked()],
    (drafted, filters, players, list): ScoredProjection[] =>
      list.filter((scoredProjection) => {
        if (drafted.has(scoredProjection.projection.playerId)) {
          return false;
        }
        // Several positions can be picked at once, so a player shows if any of them fits.
        return filters.some((filter) =>
          positionFilter.matches(scoredProjection.projection, players, filter),
        );
      }),
  );

  const boardRanks = memo(
    () => [ranked()],
    (list): ReadonlyMap<number, number> =>
      new Map(list.map((sp, index) => [sp.projection.playerId, index + 1])),
  );

  const available = memo(
    () => [searchTerm(), availableAtPositions(), playerMap()],
    (rawTerm, atPositions, players): ScoredProjection[] => {
      const term = rawTerm.trim().toLowerCase();
      if (!term) {
        return atPositions;
      }
      return atPositions.filter((scoredProjection) =>
        players.get(scoredProjection.projection.playerId)?.name.toLowerCase().includes(term),
      );
    },
  );

  const visibleCount = signals.linked([searchTerm, selectedPositions, pageSize], () => pageSize());
  const visibleAvailable = memo(
    () => [available(), visibleCount()],
    (list, count) => list.slice(0, count),
  );
  const hasMoreAvailable = () => visibleCount() < available().length;

  const tiers = memo(
    () => [ranked(), playerMap(), scoringType(), leagueSize(), rosterSlots()],
    (list, players, scoring, size, slots): Map<TierPosition, PositionTiers> => {
      if (!deps.tiersEnabled) {
        return new Map();
      }
      return tierRules.tiersByPosition({
        ranked: list,
        players,
        scoringType: scoring,
        leagueSize: size,
        rosterSlots: slots,
      });
    },
  );

  const filteredTierPosition = (): TierPosition | null => {
    const selected = selectedPositions();
    return selected.length === 1 ? tierRules.tierPositionForFilter(selected[0]) : null;
  };

  const tierBadges = memo(
    () => [tiers(), filteredTierPosition(), visibleAvailable()],
    (byPosition, position, visible): Map<number, TierBadge> => {
      if (byPosition.size === 0) {
        return new Map();
      }
      const badges = new Map<number, TierBadge>();
      for (const scoredProjection of visible) {
        const playerId = scoredProjection.projection.playerId;
        const badge = tierRules.badgeFor(playerId, byPosition, position);
        if (badge) {
          badges.set(playerId, badge);
        }
      }
      return badges;
    },
  );

  const openSlotKeys = (): Set<keyof RosterSlots> =>
    new Set(
      roster()
        .slots.filter((slot) => slot.playerId === null)
        .map((slot) => slot.slotKey),
    );

  const tierStrip = memo(
    () => [tiers(), draftedIds(), playerMap(), roster(), ranked()],
    (byPosition, drafted, players, _roster, list): TierStripEntry[] => {
      if (byPosition.size === 0) {
        return [];
      }
      const openSlots = openSlotKeys();
      const entries: TierStripEntry[] = [];

      for (const position of TIER_POSITIONS) {
        const tierByPlayerId = byPosition.get(position)?.tierByPlayerId;
        if (!tierByPlayerId) {
          continue;
        }
        const stillAvailable = list.filter(
          (scoredProjection) =>
            !drafted.has(scoredProjection.projection.playerId) &&
            tierByPlayerId.has(scoredProjection.projection.playerId) &&
            positionFilter.matches(scoredProjection.projection, players, position),
        );
        if (stillAvailable.length === 0) {
          continue;
        }
        // The list is ranked, so the first one left is in the best tier still available.
        const tier = tierByPlayerId.get(stillAvailable[0].projection.playerId)!;
        const remaining = stillAvailable.filter(
          (scoredProjection) => tierByPlayerId.get(scoredProjection.projection.playerId) === tier,
        ).length;
        entries.push({
          position,
          tier,
          remaining,
          needed: positionStillNeeded(position, openSlots),
        });
      }
      return entries;
    },
  );

  function positionStillNeeded(
    position: TierPosition,
    openSlots: ReadonlySet<keyof RosterSlots>,
  ): boolean {
    if (openSlots.has('bn')) {
      return true;
    }
    if (position === 'G') {
      return openSlots.has('g');
    }
    return (
      openSlots.has(position.toLowerCase() as keyof RosterSlots) ||
      openSlots.has('util') ||
      (position !== 'D' && openSlots.has('f')) ||
      ((position === 'LW' || position === 'RW') && openSlots.has('w'))
    );
  }

  const roster = memo(
    () => [myPicks(), playerMap(), rosterSlots()],
    (mine, players, slots) => rosterRules.deriveRoster(mine, players, slots),
  );
  const draftedCount = () => myPicks().length;
  const totalSlots = () => roster().slots.length;

  const pickNumber = () => picks().length + 1;
  const totalPicks = () => teams().length * totalSlots();
  const isComplete = () => totalPicks() > 0 && picks().length >= totalPicks();
  const currentSlot = (): DraftSlot | null =>
    isComplete() ? null : snake.slotForPick(pickNumber(), order());
  const upNextTeam = () => {
    const slot = currentSlot();
    return slot ? (teamById().get(slot.teamId) ?? null) : null;
  };
  const isMyPick = () => !!upNextTeam()?.mine;
  const namesUpNextTeam = () => following() || followedLeague() === null;
  const awaitingLeagueDraft = () => (following() || followLoading()) && picks().length === 0;
  const myDraftPosition = () => {
    const teamId = myTeamId();
    return teamId === null ? 0 : order().indexOf(teamId) + 1;
  };
  const lastLeagueDraft = signal<LeagueDraftResponse | null>(null);
  const leagueOrderKnown = () => following() && !!lastLeagueDraft()?.orderKnown;
  const seatUnknown = () => seatIsGuess(draft(), lastLeagueDraft());
  const seatRequired = () => !following() && !followLoading() && seatUnknown();
  const leagueFirstPick = () => {
    const seat = myDraftPosition();
    return leagueOrderKnown() && seat > 0 ? seat : null;
  };
  const canUndo = () => picks().length > 0 && !following();
  const followedLeague = memo(
    () => [yahooSync()],
    (yahoo): FollowedLeague | null =>
      yahoo ? { platform: 'Yahoo', id: yahoo.leagueKey, name: yahoo.leagueName } : null,
  );
  const canFollow = () => followedLeague() !== null && !finished();
  const rankingsParams = (): { draft: string } | null => {
    const id = draftId();
    return finished() && id ? { draft: id } : null;
  };
  const syncAvailable = () => !finished();
  const leagueSettings = () => league();
  const finished = () => !!draft()?.finishedAt;
  const leagueDraftSeen = signal<{
    readonly leagueId: string;
    readonly draft: LeagueDraftResponse;
  } | null>(null);
  let syncedFromAsked: string | null = null;
  const syncedFrom = (): FollowedLeague | null => {
    const followed = followedLeague();
    const seen = leagueDraftSeen();
    return finished() &&
      followed !== null &&
      seen?.leagueId === followed.id &&
      isLeagueDraft(draft(), seen.draft)
      ? followed
      : null;
  };

  // A draft is a board of its own, holding a copy of whatever it was started against, so there
  // is no projection behind it to go back to — and the board it was copied from may since have
  // been edited or deleted. Leaving returns to the drafts.
  const exitLink = '/draft';

  const pickRounds = memo(
    () => [teamById(), teams().length, picks()],
    (byId, teamCount, list): DraftPickRound[] => {
      if (teamCount === 0) {
        return [];
      }
      const rounds: DraftPickRound[] = [];
      list.forEach((pick, index) => {
        const overall = index + 1;
        const round = Math.ceil(overall / teamCount);
        const team = byId.get(pick.teamId);
        const entry = {
          overall,
          teamName: team?.name ?? '',
          mine: team?.mine ?? false,
          playerId: pick.playerId,
        };
        const current = rounds[rounds.length - 1];
        if (current && current.round === round) {
          current.picks.push(entry);
        } else {
          rounds.push({ round, picks: [entry] });
        }
      });
      rounds.reverse();
      rounds.forEach((group) => {
        group.picks.reverse();
      });
      return rounds;
    },
  );

  const editingInfo = memo(
    () => [editingPick(), picks(), teamById()],
    (overall, list, byId) => {
      if (overall === null) {
        return null;
      }
      const pick = list[overall - 1];
      if (!pick) {
        return null;
      }
      const team = byId.get(pick.teamId);
      return { overall, teamName: team?.name ?? '', mine: team?.mine ?? false };
    },
  );

  const removalPreview = memo(
    () => [pendingRemoval(), picks(), order(), teamById()],
    (overall, list, draftOrder, byId) => {
      if (overall === null) {
        return null;
      }
      const target = list[overall - 1];
      if (!target) {
        return null;
      }
      const targetTeam = byId.get(target.teamId);
      const positions = Array.from(
        { length: list.length - overall },
        (_, index) => overall + 1 + index,
      );
      const changes = positions.map((position) => {
        const oldSlot = snake.slotForPick(position, draftOrder);
        const newSlot = snake.slotForPick(position - 1, draftOrder);
        const oldTeam = oldSlot ? byId.get(oldSlot.teamId) : undefined;
        const newTeam = newSlot ? byId.get(newSlot.teamId) : undefined;
        return {
          playerId: list[position - 1].playerId,
          oldOverall: position,
          newOverall: position - 1,
          oldTeamName: oldTeam?.name ?? '',
          newTeamName: newTeam?.name ?? '',
          teamChanged: oldSlot?.teamId !== newSlot?.teamId,
          affectsMine: !!oldTeam?.mine || !!newTeam?.mine,
        };
      });
      return {
        overall,
        playerId: target.playerId,
        teamName: targetTeam?.name ?? '',
        mine: targetTeam?.mine ?? false,
        changes,
      };
    },
  );

  /**
   * Angular's constructor effects, checked after each draw (the two that move the focus are the
   * page's ref callbacks). Each does nothing once it has acted, so checking after every draw acts
   * as Angular's does after each change of what it reads.
   */
  function runEffects(): void {
    if (!attached) {
      return;
    }
    // A board left following picks the league's draft back up once the board can follow again.
    if (resumeFollowing() && canFollow()) {
      resumeFollowing.set(false);
      requestFollow();
    }
    // A board opened finished asks its league once whether these are the league's picks.
    const followed = followedLeague();
    if (
      loaded() &&
      finished() &&
      followed !== null &&
      leagueDraftSeen()?.leagueId !== followed.id
    ) {
      askWhereFinishedBoardCameFrom(followed);
    }
    // A new draft with a league to follow is made from the league's own board, with no setup.
    if (isNewDraft() && loaded() && followedLeague() !== null && !leagueStartFailed()) {
      startFromLeague();
    }
  }

  /** A reply's own work, dropped once the page has been left (`takeUntilDestroyed`). */
  function whileHere<T>(
    call: Promise<T>,
    next: (value: T) => void,
    error?: (error: unknown) => void,
  ): void {
    call.then(
      (value) => {
        if (attached) {
          next(value);
        }
      },
      (failure: unknown) => {
        if (attached) {
          error?.(failure);
        }
      },
    );
  }

  /** Angular's `ngOnInit`. */
  function init(address: DraftModeAddress): void {
    // Yahoo's consent is a full-page round trip, so whatever was open when it left is gone. Asked
    // once, here, so the settings it left from open again instead of the user starting over.
    backFromYahoo.set(deps.returnedTo(address.url));
    setupOpen.set(backFromYahoo());
    const presetId = address.preset;
    if (presetId !== null) {
      openUnsavedPresetDraft(presetId);
      return;
    }
    const boardId = address.board;
    if (boardId !== null) {
      openUnsavedBoardDraft(boardId);
      return;
    }
    const id = address.id;
    if (!id) {
      navigate('/projections');
      return;
    }
    whileHere(
      Promise.all([calls.loadProjection(id), calls.getPlayers()]),
      ([projection, players]) => {
        // Only a draft is opened here. A board's own address is the editor's, and a board
        // holds no draft of its own any more — an old link to one redirects to a fresh setup.
        if (projection.kind !== 'draft') {
          navigate(`/draft/new/board/${encodeURIComponent(projection.id)}`, { replace: true });
          return;
        }
        draftId.set(projection.id);
        draftName.set(projection.name);
        data.set(projection.data);
        // Corrected before anything sees the pool, so a pick lands in the slot this owner's
        // league says the player is eligible for rather than the one the read model reports.
        const pool = applyPositionOverrides(
          players,
          serializer.fromProjectionData(projection.data).positionOverrides,
        );
        allPlayers.set(pool);
        const loadedDraft = serializer.fromProjectionData(projection.data).draft;
        draft.set(loadedDraft);
        resumeFollowing.set(!!loadedDraft?.following && !loadedDraft.finishedAt);
        // A draft saved before drafts held a league is ranked by the projection's, and takes a
        // copy of it with its next save.
        league.set(loadedDraft?.settings ?? draftSettingsFromProjection(projection.data.settings));
        loaded.set(true);
      },
      (error) => {
        if (isNotFound(error)) {
          notifications.notice(
            "That draft isn't in this account. It may have been deleted, or belong to another account.",
          );
        } else {
          notifications.error("Couldn't load the draft. Please try again.");
        }
        navigate('/projections');
      },
    );
  }

  function openUnsavedPresetDraft(presetId: string): void {
    const preset = presetById(presetId);
    if (!preset) {
      navigate('/draft');
      return;
    }
    unsavedPreset.set(preset);
    proposeName(preset.name);
    const defaults = serializer.toProjectionData(
      createDefaultProjectionState((key) => statInfo.isRateStat(key)),
    );
    data.set(defaults);
    // What a new projection would be ranked by, until the setup says otherwise.
    league.set(draftSettingsFromProjection(defaults.settings));
    whileHere(
      calls.getPlayers(),
      (players) => {
        allPlayers.set(players);
        loaded.set(true);
      },
      () => {
        notifications.error("Couldn't load the draft. Please try again.");
        navigate('/draft');
      },
    );
  }

  function openUnsavedBoardDraft(boardId: string): void {
    unsavedBoard.set(boardId);
    whileHere(
      Promise.all([calls.loadProjection(boardId), calls.getPlayers()]),
      ([board, players]) => {
        if (board.kind === 'draft') {
          // A draft is not something to draft against; its own address is where it opens.
          navigate(`/drafts/${encodeURIComponent(board.id)}`, { replace: true });
          return;
        }
        proposeName(board.name);
        data.set(board.data);
        const pool = applyPositionOverrides(
          players,
          serializer.fromProjectionData(board.data).positionOverrides,
        );
        allPlayers.set(pool);
        // The board's own league, until the setup says otherwise.
        league.set(draftSettingsFromProjection(board.data.settings));
        loaded.set(true);
      },
      (error) => {
        if (isNotFound(error)) {
          notifications.notice(
            "That projection isn't in this account. It may have been deleted, or belong to another account.",
          );
        } else {
          notifications.error("Couldn't open that board. Please try again.");
        }
        navigate('/draft');
      },
    );
  }

  function proposeName(preferred: string): void {
    draftName.set(preferred);
    whileHere(
      calls.listAll(),
      (rows) => {
        if (nameIsTheirs() || draftId()) {
          return;
        }
        const drafts = rows.filter((row) => row.kind === 'draft').map((row) => row.name);
        draftName.set(freeNameFrom(preferred, drafts));
      },
      // Angular subscribes with `next` alone: a failure leaves the plain name, and RxJS rethrows
      // it, which reports it.
      (failure) => deps.report(failure),
    );
  }

  function draftCurrent(playerId: number): void {
    const slot = currentSlot();
    if (following() || !slot || draftedIds().has(playerId)) {
      return;
    }
    mutate((current) => ({
      ...current,
      picks: [...current.picks, { playerId, teamId: slot.teamId }],
    }));
  }

  function undoLast(): void {
    if (following() || !picks().length) {
      return;
    }
    unlessItBreaksSync(() =>
      mutate((current) => ({ ...current, picks: current.picks.slice(0, -1) })),
    );
  }

  function startEditPick(overall: number): void {
    if (following()) {
      return;
    }
    unlessItBreaksSync(() => editingPick.set(overall));
  }

  function unlessItBreaksSync(edit: () => void): void {
    if (syncedFrom() === null) {
      edit();
    } else {
      pendingSyncBreak.set(edit);
    }
  }

  function confirmSyncBreak(): void {
    const edit = pendingSyncBreak();
    pendingSyncBreak.set(null);
    edit?.();
  }

  function cancelSyncBreak(): void {
    pendingSyncBreak.set(null);
  }

  function cancelEditPick(): void {
    editingPick.set(null);
  }

  function replacePick(playerId: number): void {
    const overall = editingPick();
    if (overall === null || draftedIds().has(playerId)) {
      return;
    }
    mutate((current) => ({
      ...current,
      picks: current.picks.map((pick, index) =>
        index + 1 === overall ? { ...pick, playerId } : pick,
      ),
    }));
    editingPick.set(null);
  }

  function removePick(overall: number): void {
    if (following() || overall < 1 || overall > picks().length) {
      return;
    }
    editingPick.set(null);
    mutate((current) => {
      const remaining = current.picks.filter((_, index) => index + 1 !== overall);
      return {
        ...current,
        picks: remaining.map((pick, index) => {
          const slot = snake.slotForPick(index + 1, current.order);
          return { playerId: pick.playerId, teamId: slot ? slot.teamId : pick.teamId };
        }),
      };
    });
  }

  function requestRemovePick(overall: number): void {
    unlessItBreaksSync(() => {
      if (overall >= picks().length) {
        removePick(overall);
      } else {
        editingPick.set(null);
        pendingRemoval.set(overall);
      }
    });
  }

  function confirmRemovePick(): void {
    const overall = pendingRemoval();
    if (overall !== null) {
      removePick(overall);
    }
    pendingRemoval.set(null);
  }

  function cancelRemovePick(): void {
    pendingRemoval.set(null);
  }

  /** Angular's `@HostListener('document:keydown.escape')`. */
  function onEscape(): void {
    // The settings' own warning goes first, and the settings stay open behind it.
    const setup = setupComponent;
    if (setup?.syncWarning()) {
      setup.cancelSyncBreak();
      return;
    }
    if (pendingSyncBreak() !== null) {
      cancelSyncBreak();
    } else if (confirmingFinish()) {
      cancelFinish();
    } else if (pendingRemoval() !== null) {
      cancelRemovePick();
    } else if (editingPick() !== null) {
      cancelEditPick();
    } else if (pendingFollow() === null) {
      // The replace-picks dialog opens over the setup, and goes before it.
      dismissSetup();
    }
  }

  function onSetupConfirmed(result: DraftSetupResult): void {
    const linkedBefore = league()?.yahooSync?.leagueKey ?? league()?.espnSync?.leagueId;
    backFromYahoo.set(false);
    // A draft not saved yet is named in its setup, which covers the heading it is otherwise
    // renamed in. Held like a rename made there: it goes with the draft when it is created.
    if (result.name !== undefined && !draftId() && result.name !== draftName()) {
      draftName.set(result.name);
      nameIsTheirs.set(true);
    }
    // Said before the league is set: a new draft with a league to follow is otherwise made from
    // the league's board the moment it has one, which is what switching sync off declined.
    if (!result.follow) {
      leagueStartFailed.set(true);
    }
    league.set(result.league);
    const linked = result.league.yahooSync ?? result.league.espnSync;
    const linkedNow = result.league.yahooSync?.leagueKey ?? result.league.espnSync?.leagueId;
    if (draftId() && linkedNow && linkedNow !== linkedBefore) {
      nameAfterLeague(linked?.leagueName);
    }
    // Syncing picks: the league sets the teams and the order from here, so the board is made
    // from the league's draft rather than from the teams in the settings.
    if (result.follow && followedLeague() !== null) {
      setupOpen.set(false);
      if (draft()) {
        save();
      }
      if (!following()) {
        followLinkedLeague();
      }
      return;
    }
    if (following()) {
      stopFollowing();
    }
    deps.capture('draft_started');
    if (isNewDraft()) {
      createDraft(result.draft);
      return;
    }
    applySetup(result.draft);
  }

  function checkSetupSync(followed: FollowedLeague): void {
    if (setupCheckRun) {
      setupCheckRun.stopped = true;
    }
    const run = { stopped: false };
    setupCheckRun = run;
    setupCheck.set({ state: 'checking' });
    whileHere(
      leagueDraft(followed),
      (answer) => {
        if (run.stopped) {
          return;
        }
        const reason = unfollowableReason(answer);
        if (reason) {
          setupCheck.set({ state: 'failed', notice: UNFOLLOWABLE_NOTICE[reason] });
          return;
        }
        setupCheck.set({ state: 'ok', league: answer });
      },
      (error) => {
        if (run.stopped) {
          return;
        }
        setupCheck.set({ state: 'failed', notice: followErrorNotice(error) });
      },
    );
  }

  function startFromLeague(): void {
    const followed = followedLeague();
    if (!followed || leagueStartInFlight) {
      return;
    }
    leagueStartInFlight = true;
    leagueStartFailed.set(false);
    followNotice.set(null);
    whileHere(
      leagueDraft(followed),
      (leagueAnswer) => {
        const reason = unfollowableReason(leagueAnswer);
        if (reason) {
          failLeagueStart(UNFOLLOWABLE_NOTICE[reason]);
          return;
        }
        deps.capture('draft_started');
        createDraft({ ...boardFromLeagueDraft(null, leagueAnswer), following: true });
      },
      (error) => {
        failLeagueStart(followErrorNotice(error));
      },
    );
  }

  function failLeagueStart(notice: string | null): void {
    leagueStartInFlight = false;
    leagueStartFailed.set(true);
    if (notice !== null) {
      followNotice.set(notice);
      setupCheck.set({ state: 'failed', notice });
    }
  }

  function createDraft(next: DraftState): void {
    const preset = unsavedPreset();
    if (preset) {
      createPresetDraft(preset, next);
      return;
    }
    const board = unsavedBoard();
    if (board) {
      createBoardDraft(board, next);
    }
  }

  function createPresetDraft(preset: Preset, next: DraftState): void {
    const projectionData = data();
    if (!projectionData || saveStatus() === 'saving') {
      return;
    }
    saveStatus.set('saving');
    // No player rows: `source` has the server fill them in. The name is the one on screen,
    // which is this page's proposal unless its owner typed over it; a clash is numbered by the
    // server, so what comes back is what it is called.
    whileHere(
      calls.createProjection({
        name: draftName(),
        kind: 'draft',
        source: preset.source,
        data: { ...projectionData, players: [], draft: withLeague(next) },
      }),
      (projection) => openCreatedDraft(projection),
      (error) => {
        saveStatus.set('idle');
        failLeagueStart(null);
        // The start page holds a locked preset back itself, so a refusal here most likely
        // means a subscription lapsed while the setup was open, and retrying cannot work.
        notifications.error(
          isPremiumRefusal(error)
            ? PREMIUM_REFUSED_MESSAGE
            : "Couldn't start the draft. Please try again.",
        );
      },
    );
  }

  function createBoardDraft(boardId: string, next: DraftState): void {
    const projectionData = data();
    if (!projectionData || saveStatus() === 'saving') {
      return;
    }
    saveStatus.set('saving');
    whileHere(
      calls.startDraft(
        boardId,
        { settings: projectionData.settings, players: [], draft: withLeague(next) },
        draftName(),
      ),
      (created) => openCreatedDraft(created),
      () => {
        saveStatus.set('idle');
        failLeagueStart(null);
        notifications.error("Couldn't start the draft. Please try again.");
      },
    );
  }

  function openCreatedDraft(created: ProjectionResponse): void {
    navigate(`/drafts/${encodeURIComponent(created.id)}`, { replace: true });
  }

  function nameAfterLeague(leagueName: string | null | undefined): void {
    const name = leagueName?.trim();
    const id = draftId();
    if (!name || !id) {
      return;
    }
    whileHere(
      calls.renameProjection(id, name, true),
      (renamed) => draftName.set(renamed.name),
      () => notifications.error("Couldn't name the draft after the league."),
    );
  }

  function startRename(): void {
    renameValue.set(draftName());
    renameError.set(null);
    isRenaming.set(true);
  }

  function cancelRename(): void {
    isRenaming.set(false);
    renameError.set(null);
  }

  function onRenameInput(value: string): void {
    renameValue.set(value);
  }

  function saveRename(): void {
    const name = renameValue().trim();
    const id = draftId();
    if (renameSaving()) {
      return;
    }
    if (!name) {
      renameError.set('Name cannot be empty.');
      return;
    }
    if (name === draftName()) {
      cancelRename();
      return;
    }
    // A draft still being set up has nothing to rename: the name is held here and goes with the
    // draft when its setup is confirmed. Nothing can clash yet, and nothing needs saving.
    if (!id) {
      draftName.set(name);
      nameIsTheirs.set(true);
      isRenaming.set(false);
      return;
    }
    renameSaving.set(true);
    renameError.set(null);
    whileHere(
      calls.renameProjection(id, name),
      (renamed) => {
        draftName.set(renamed.name);
        nameIsTheirs.set(true);
        renameSaving.set(false);
        isRenaming.set(false);
      },
      (error) => {
        renameSaving.set(false);
        const conflict = error instanceof HttpError && error.status === 409;
        renameError.set(
          conflict ? 'You already have a draft with that name.' : "Couldn't rename the draft.",
        );
      },
    );
  }

  function withLeague(next: DraftState): DraftState {
    const settings = league();
    return settings ? { ...next, settings } : next;
  }

  function applySetup(next: DraftState): void {
    // The board is the user's from here: whatever the league last said about its order no longer
    // speaks for it, and a seat chosen in the setup is not a guess.
    lastLeagueDraft.set(null);
    draft.set(next);
    setupOpen.set(false);
    editingPick.set(null);
    save();
  }

  function cancelSetup(): void {
    backFromYahoo.set(false);
    if (setupDismissible()) {
      setupOpen.set(false);
    } else {
      navigate(exitLink);
    }
  }

  function dismissSetup(): void {
    if (setupShown() && setupDismissible()) {
      backFromYahoo.set(false);
      setupOpen.set(false);
    }
  }

  function editTeams(): void {
    editingPick.set(null);
    // A board that is following has the league's answer already, so its settings open locked to
    // it; any other asks the league once syncing is switched on in them.
    const last = lastLeagueDraft();
    setupCheck.set(following() && last ? { state: 'ok', league: last } : { state: 'idle' });
    setupOpen.set(true);
  }

  function requestFollow(): void {
    const followed = followedLeague();
    if (!followed || following() || followLoading()) {
      return;
    }
    followNotice.set(null);
    followLoading.set(true);
    whileHere(
      leagueDraft(followed),
      (leagueAnswer) => {
        followLoading.set(false);
        const reason = unfollowableReason(leagueAnswer);
        if (reason) {
          failFollow(UNFOLLOWABLE_NOTICE[reason]);
          return;
        }
        if (isLeagueBoard(draft(), leagueAnswer)) {
          startFollowing(followed, leagueAnswer);
        } else {
          pendingFollow.set(leagueAnswer);
        }
      },
      (error) => {
        followLoading.set(false);
        failFollow(followErrorNotice(error));
      },
    );
  }

  function failFollow(notice: string): void {
    followNotice.set(notice);
    setupCheck.set({ state: 'failed', notice });
  }

  function askWhereFinishedBoardCameFrom(followed: FollowedLeague): void {
    if (syncedFromAsked === followed.id) {
      return;
    }
    syncedFromAsked = followed.id;
    whileHere(
      leagueDraft(followed),
      (answer) => leagueDraftSeen.set({ leagueId: followed.id, draft: answer }),
      () => undefined,
    );
  }

  function leagueDraft(followed: FollowedLeague): Promise<LeagueDraftResponse> {
    return calls.leagueDraft(followed.id);
  }

  function followLinkedLeague(): void {
    if (isNewDraft()) {
      startFromLeague();
    } else {
      requestFollow();
    }
  }

  function confirmFollow(): void {
    const pending = pendingFollow();
    const followed = followedLeague();
    pendingFollow.set(null);
    if (pending && followed) {
      startFollowing(followed, pending);
    }
  }

  function cancelFollow(): void {
    pendingFollow.set(null);
    rememberFollowing(false);
  }

  function stopPolling(): void {
    if (followRun) {
      followRun.stopped = true;
      clearTimeout(followRun.timer);
      clearInterval(followRun.interval);
      if (followRun.shown) {
        document.removeEventListener('visibilitychange', followRun.shown);
      }
    }
    followRun = null;
  }

  function stopFollowing(): void {
    stopPolling();
    following.set(false);
    // A board whose seat is still the league's guess stays saved following until the setup has a
    // seat for it, so a reload picks the league's draft back up rather than open a board that would
    // be drafted on the guess.
    if (!seatUnknown()) {
      rememberFollowing(false);
    }
  }

  function rememberFollowing(on: boolean): void {
    const current = draft();
    if (!current || !!current.following === on) {
      return;
    }
    draft.set({ ...current, following: on || undefined });
    save();
  }

  function startFollowing(followed: FollowedLeague, leagueAnswer: LeagueDraftResponse): void {
    following.set(true);
    editingPick.set(null);
    pendingRemoval.set(null);
    setupOpen.set(false);
    deps.capture('draft_follow_started');
    if (!applyLeagueDraft(leagueAnswer, followed)) {
      return;
    }
    // A hidden tab skips its turn rather than queueing one, and a slow answer is never overtaken
    // by the next request. Coming back into view asks at once and starts the count again: the
    // user was most likely on the league's own tab, making picks this board has not seen.
    // (Angular's `timer(firstIn, FOLLOW_POLL_MS)`, restarted by `switchMap` on each return to
    // view, under `exhaustMap`.)
    const run: FollowRun = { stopped: false, inFlight: false };
    const tick = () => {
      if (run.stopped || document.hidden || run.inFlight) {
        return;
      }
      run.inFlight = true;
      leagueDraft(followed).then(
        (next) => {
          run.inFlight = false;
          if (!run.stopped && attached) {
            applyLeagueDraft(next, followed);
          }
        },
        (error: unknown) => {
          run.inFlight = false;
          if (!run.stopped && attached) {
            onFollowError(error);
          }
        },
      );
    };
    const count = (firstIn: number) => {
      clearTimeout(run.timer);
      clearInterval(run.interval);
      run.timer = setTimeout(() => {
        run.interval = setInterval(tick, FOLLOW_POLL_MS);
        tick();
      }, firstIn);
    };
    run.shown = () => {
      if (!document.hidden) {
        count(0);
      }
    };
    document.addEventListener('visibilitychange', run.shown);
    followRun = run;
    count(FOLLOW_POLL_MS);
  }

  function holdsEveryPick(board: DraftState, leagueAnswer: LeagueDraftResponse): boolean {
    const total = board.teams.length * totalSlots();
    const leagueTotal = leagueAnswer.totalPicks ?? 0;
    return total > 0 && board.picks.length >= Math.max(total, leagueTotal);
  }

  function applyLeagueDraft(leagueAnswer: LeagueDraftResponse, followed: FollowedLeague): boolean {
    const reason = unfollowableReason(leagueAnswer);
    if (reason) {
      followNotice.set(UNFOLLOWABLE_NOTICE[reason]);
      stopFollowing();
      return false;
    }
    lastLeagueDraft.set(leagueAnswer);
    leagueDraftSeen.set({ leagueId: followed.id, draft: leagueAnswer });
    const current = draft();
    // A draft the league has finished is brought over whole and finishes the board with it:
    // nothing is left to follow, and a board still open beside a switch that turned itself off
    // read as a sync that refused to start.
    //
    // So does its last pick. Yahoo reports the draft over (`postdraft`) half a minute to a minute
    // after that pick lands, and until then the board read "Draft complete" with no way on: no
    // power rankings, and no Finish draft while following.
    const leagueBoard = boardFromLeagueDraft(current, leagueAnswer);
    const leagueFinished =
      leagueAnswer.status === 'FINISHED' || holdsEveryPick(leagueBoard, leagueAnswer);
    // The switch is saved with the board it put in place, in the same save.
    const board = {
      ...leagueBoard,
      following: !leagueFinished || undefined,
    };
    const next =
      leagueFinished && !current?.finishedAt
        ? { ...board, finishedAt: new Date().toISOString() }
        : board;
    if (
      !sameBoard(current, next) ||
      next.finishedAt !== current?.finishedAt ||
      !!next.following !== !!current?.following
    ) {
      draft.set(next);
      save();
    }
    followNotice.set(null);
    if (leagueFinished) {
      stopFollowing();
      return false;
    }
    return true;
  }

  function onFollowError(error: unknown): void {
    const status = error instanceof HttpError ? error.status : 0;
    if (status === 400 || status === 404 || status === 424) {
      followNotice.set(followErrorNotice(error));
      stopFollowing();
      return;
    }
    followNotice.set('Sync unavailable at the moment.');
  }

  function followErrorNotice(error: unknown): string {
    const status = error instanceof HttpError ? error.status : 0;
    if (status === 424) {
      return "Yahoo refused access to this league's draft.";
    }
    return "Couldn't load the Yahoo draft.";
  }

  function requestFinishDraft(): void {
    // A followed board finishes when the league's draft does. Finishing it by hand mid-draft
    // took the sync switch away while Yahoo's draft went on, so it is not offered then.
    if (following()) {
      return;
    }
    // Always confirm — finishing marks the draft done and changes where it opens next time,
    // so it's worth an explicit "yes". The dialog's copy adapts to a full vs. early finish.
    confirmingFinish.set(true);
  }

  function cancelFinish(): void {
    confirmingFinish.set(false);
  }

  function finishDraft(): void {
    confirmingFinish.set(false);
    persistDraft((current) => ({ ...current, finishedAt: new Date().toISOString() }));
  }

  function togglePositionFilter(filter: PositionFilter): void {
    if (filter === 'ALL') {
      selectedPositions.set(['ALL']);
      return;
    }
    // "All skaters" is a shortcut to the four skater chips, so any of them can be taken off after.
    if (filter === 'SKATER') {
      selectedPositions.set(isAllSkaters(selectedPositions()) ? ['ALL'] : [...SKATER_POSITIONS]);
      return;
    }
    const chosen = selectedPositions().filter((position) => position !== 'ALL');
    const next = chosen.includes(filter)
      ? chosen.filter((position) => position !== filter)
      : [...chosen, filter];
    selectedPositions.set(next.length ? next : ['ALL']);
  }

  function showMore(): void {
    visibleCount.update((count) => count + pageSize());
  }

  function mutate(change: (current: DraftState) => DraftState): void {
    // Any edit to the picks reopens a finished draft — it's in progress again until the
    // manager finishes it anew (even a swap that leaves every slot filled). Finishing sets
    // finishedAt via persistDraft, outside this path; merely opening the board to look
    // doesn't touch the picks, so it stays finished.
    persistDraft((current) => {
      const next = change(current);
      return next.finishedAt ? { ...next, finishedAt: undefined } : next;
    });
  }

  function persistDraft(change: (current: DraftState) => DraftState, onSaved?: () => void): void {
    draft.update((current) => (current ? change(current) : current));
    save(onSaved);
  }

  function save(onSaved?: () => void): void {
    const id = draftId();
    const projectionData = data();
    if (!id || !projectionData) {
      return;
    }
    // Draft mode only ever moves picks around, so the player rows are left out entirely and
    // the server keeps the stored ones. They are ~0.5 MB, and re-uploading them on every pick
    // made saving depend on an upload that fails outright on a slow connection.
    // The projection's settings go back exactly as they were loaded: the draft's league is saved
    // with the draft, so nothing done here changes the projection it is played against.
    const current = draft();
    const updated: UpdateProjectionData = {
      settings: projectionData.settings,
      draft: current ? withLeague(current) : undefined,
    };
    saveStatus.set('saving');
    whileHere(
      calls.updateProjection(id, { name: draftName(), data: updated }),
      () => {
        saveStatus.set('saved');
        onSaved?.();
      },
      () => saveStatus.set('error'),
    );
  }

  return {
    /** For `useSyncExternalStore`: the page draws again whenever a signal changes. */
    subscribe: signals.subscribe,
    snapshot: signals.snapshot,
    /**
     * The page coming onto the screen: `ngOnInit` the first time. React's development checks
     * take a page off and put it back once as it first draws; that keeps what is on its way.
     */
    attach(address: DraftModeAddress): void {
      attached = true;
      if (!started) {
        started = true;
        init(address);
      }
    },
    /** The page leaving: replies still on their way are dropped, and following stops polling. */
    detach(): void {
      attached = false;
      stopPolling();
      if (setupCheckRun) {
        setupCheckRun.stopped = true;
      }
    },
    runEffects,
    /** The settings' handle as they come and go: their `ref`. */
    attachSetup(handle: DraftSetupHandle | null): void {
      setupComponent = handle;
    },

    // Angular's members, by their names.
    draftId,
    draftName,
    isNewDraft,
    isRenaming,
    renameValue,
    renameSaving,
    renameError,
    loaded,
    saveStatus,
    searchTerm,
    selectedPositions,
    pageSize,
    showStats,
    pageSizeOptions,
    positionFilters,
    draft,
    setupOpen,
    editingPick,
    pendingRemoval,
    pendingSyncBreak,
    confirmingFinish,
    following,
    followLoading,
    followNotice,
    setupCheck,
    pendingFollow,
    pendingFollowKeepsTeams,
    backFromYahoo,
    lookup,
    playerMap,
    scoringType,
    statColumns,
    scoreHeading,
    statWeights,
    rosterSlots,
    leagueSize,
    yahooSync,
    teams,
    order,
    picks,
    boardReady,
    phase,
    setupShown,
    setupDismissible,
    startingFromLeague,
    boardRanks,
    available,
    visibleCount,
    visibleAvailable,
    hasMoreAvailable,
    tiers,
    tierBadges,
    tierStrip,
    roster,
    draftedCount,
    totalSlots,
    pickNumber,
    totalPicks,
    isComplete,
    currentSlot,
    upNextTeam,
    isMyPick,
    namesUpNextTeam,
    awaitingLeagueDraft,
    myDraftPosition,
    seatUnknown,
    seatRequired,
    leagueFirstPick,
    canUndo,
    followedLeague,
    canFollow,
    rankingsParams,
    syncAvailable,
    leagueSettings,
    finished,
    syncedFrom,
    exitLink,
    pickRounds,
    editingInfo,
    removalPreview,
    draftCurrent,
    undoLast,
    startEditPick,
    confirmSyncBreak,
    cancelSyncBreak,
    cancelEditPick,
    replacePick,
    removePick,
    requestRemovePick,
    confirmRemovePick,
    cancelRemovePick,
    onEscape,
    onSetupConfirmed,
    checkSetupSync,
    startRename,
    cancelRename,
    onRenameInput,
    saveRename,
    applySetup,
    cancelSetup,
    dismissSetup,
    editTeams,
    requestFollow,
    confirmFollow,
    cancelFollow,
    stopFollowing,
    requestFinishDraft,
    cancelFinish,
    finishDraft,
    togglePositionFilter,
    showMore,
  };
}

/** The page model `createDraftModePage` makes, which the page draws and its spec reads. */
export type DraftModePage = ReturnType<typeof createDraftModePage>;
