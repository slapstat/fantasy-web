import {
  closestCenter,
  type CollisionDetection,
  DndContext,
  type DndContextProps,
  DragOverlay,
  type DropAnimation,
  defaultDropAnimationSideEffects,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  type CSSProperties,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import type { DraftSettings } from '../../../../src/app/api/models/draft-settings';
import type { DraftState } from '../../../../src/app/api/models/draft-state';
import type { DraftTeam } from '../../../../src/app/api/models/draft-team';
import type { RosterSlots } from '../../../../src/app/api/models/roster-slots';
import type {
  DraftSyncCheck,
  FollowedLeague,
  LinkedLeague,
} from '../../../../src/app/draft-mode/league-draft-follow';
import { FULL_SEASON_GAMES } from '../../../../src/app/draft-projection/projection-defaults';
import type { ScoringStatKey } from '../../../../src/app/models/stat-key.model';
import {
  draftSettingsOf,
  type LeagueSettings,
  leagueSettingsFromDraft,
  withEspnImport,
  withYahooImport,
} from '../../../../src/app/shared/league-settings/league-settings';
import {
  settleWholeField,
  typedWhole,
  type WholeRange,
} from '../../../../src/app/shared/whole-number-field';
import { useBoundValue } from '../../../shared/bound-value';
import { moduleClasses } from '../../../shared/class-names';
import { HelpTip } from '../../../shared/help-tip/help-tip';
import { Icon } from '../../../shared/icon/icon';
import { LeagueSettingsControls } from '../../../shared/league-settings-controls/league-settings-controls';
import {
  type EspnSyncResult,
  LeagueSync,
  type YahooSyncResult,
} from '../../../shared/league-sync/league-sync';
import { useLinkedState } from '../../../shared/linked-state';
import { LoadingIndicator } from '../../../shared/loading-indicator/loading-indicator';
import { Notice } from '../../../shared/notice/notice';
import { RosterSlotsEditor } from '../../../shared/roster-slots-editor/roster-slots-editor';
import { StatWeightsEditor } from '../../../shared/stat-weights-editor/stat-weights-editor';
import { SyncWarningDialog } from '../../../shared/sync-warning-dialog/sync-warning-dialog';
import { ToggleSwitch } from '../../../shared/toggle-switch/toggle-switch';
import styles from './draft-setup.module.css';

const cx = moduleClasses(styles);

interface SetupRow {
  readonly id: string;
  readonly name: string;
  readonly mine: boolean;
}

export interface DraftSetupResult {
  draft: DraftState;
  /** The league the draft is ranked by, its size the number of teams set up. */
  league: DraftSettings;
  /** The name typed for a draft that does not exist yet; absent where the setup asked none. */
  name?: string;
  /**
   * Whether the draft follows its league's draft from here. The league then sets the teams and
   * the order, so `draft` is not what the board is made from.
   */
  follow: boolean;
}

/**
 * What the page reaches into the settings for, as Angular's reads `setupComponent()`: its Escape
 * on the document closes the sync warning first, and the settings stay open behind it.
 */
export interface DraftSetupHandle {
  /** The warning shown on Save when a changed order would take the board out of its league's draft. */
  syncWarning(): FollowedLeague | null;
  cancelSyncBreak(): void;
}

export interface DraftSetupProps {
  readonly initial?: DraftState | null;
  /**
   * Whether the user's seat in `initial` is one somebody chose. False for a board whose order is
   * only the league's team list, taken before the league set its draft order: the seat is asked
   * for again, and there is no going back to a board that would be played on a guess.
   */
  readonly positionKnown?: boolean;
  readonly seedName?: string;
  /**
   * The league the draft is ranked by as it stands: the draft's own, or what it starts from. The
   * settings edit a copy of it, which starts again whenever a different object is handed in, as
   * Angular's `linkedSignal` does: the page hands in the one it keeps, not one built each render.
   */
  readonly league: DraftSettings;
  /** Whether a Yahoo league's draft can be followed here. An ESPN league is only scored from. */
  readonly syncAvailable?: boolean;
  /** Whether the board follows its league's draft as the settings open. */
  readonly following?: boolean;
  /** What the linked league answered when asked for its draft, which the page does the asking of. */
  readonly syncCheck?: DraftSyncCheck;
  /** Whether a Yahoo connect started in the import has just come back, so it opens on Yahoo. */
  readonly openImport?: boolean;
  /**
   * The name a draft not saved yet will be created under, to be changed here. The setup covers
   * the page's heading, where a saved draft is renamed, so a new one is named in the setup. Null
   * for a saved draft.
   */
  readonly draftName?: string | null;
  /**
   * The league whose draft the board in `initial` is, pick for pick, or null. Its teams and its
   * order are the league's then, and changing either makes the board the user's own.
   */
  readonly boardSyncedFrom?: FollowedLeague | null;
  readonly onConfirmed?: (result: DraftSetupResult) => void;
  readonly onCancelled?: () => void;
  /** Asks the page whether this league's draft can be followed; `syncCheck` is the answer. */
  readonly onSyncCheckRequested?: (league: FollowedLeague) => void;
  readonly ref?: Ref<DraftSetupHandle>;
}

const MIN_TEAMS = 2;
const MAX_TEAMS = 32;
const GOALIE_GAMES: WholeRange = { min: 0, max: FULL_SEASON_GAMES };

const IDLE: DraftSyncCheck = { state: 'idle' };

/** The league the settings were imported from. */
function linkedOf(league: LeagueSettings): LinkedLeague | null {
  const { yahooSync, espnSync } = league;
  if (yahooSync) {
    return { platform: 'Yahoo', id: yahooSync.leagueKey, name: yahooSync.leagueName };
  }
  if (espnSync?.leagueId) {
    return {
      platform: 'ESPN',
      id: espnSync.leagueId,
      name: espnSync.leagueName ?? espnSync.leagueId,
    };
  }
  return null;
}

/** The linked league, where its draft can be followed here: a Yahoo league, never an ESPN one. */
function followableOf(linked: LinkedLeague | null, syncAvailable: boolean): FollowedLeague | null {
  return linked?.platform === 'Yahoo' && syncAvailable ? linked : null;
}

function pickedTeams(initial: DraftState | null): Set<string> {
  return new Set((initial?.picks ?? []).map((pick) => pick.teamId));
}

/**
 * The teams with teams added or dropped toward `count`, as far as the bounds and the picks already
 * made allow: Angular's `resizeTo`, which adds at the end and drops the last team that is not the
 * user's and has no picks, one at a time, until none such is left.
 */
function resized(rows: readonly SetupRow[], count: number, picked: Set<string>): SetupRow[] {
  const target = Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, count));
  let next = [...rows];
  while (next.length < target) {
    next = [...next, { id: crypto.randomUUID(), name: '', mine: false }];
  }
  while (next.length > target) {
    const index = next.findLastIndex((row) => !row.mine && !picked.has(row.id));
    if (index < 0) {
      break;
    }
    next = next.filter((_, i) => i !== index);
  }
  return next;
}

/**
 * What each team is saved as when its field is left blank: the user's own team "My Team", and the
 * others "Team N", numbered down the order without the user's. Shown in the empty fields, so what
 * is saved is what was on screen.
 */
function defaultNamesOf(rows: readonly SetupRow[], markedId: string | null): string[] {
  let others = 0;
  return rows.map((row) => (row.id === markedId ? 'My Team' : `Team ${++others}`));
}

/** The team marked "You", or null while no seat is chosen (see `markedId` below). */
function markedIdOf(rows: readonly SetupRow[], draftPositionKnown: boolean): string | null {
  return draftPositionKnown ? (rows.find((row) => row.mine)?.id ?? null) : null;
}

/** The team's name as it would be saved now: as typed, or its default. */
function nameAt(rows: readonly SetupRow[], index: number, draftPositionKnown: boolean): string {
  return (
    rows[index]?.name.trim() ||
    defaultNamesOf(rows, markedIdOf(rows, draftPositionKnown))[index] ||
    ''
  );
}

/** Angular's `ngOnInit`: the teams the settings open with, read once from `initial`. */
function openingSetup(
  initial: DraftState | null,
  positionKnown: boolean,
  league: DraftSettings,
): { rows: SetupRow[]; draftPositionKnown: boolean; teamCountKnown: boolean } {
  if (initial && initial.teams.length >= MIN_TEAMS) {
    return {
      rows: initial.order.map((id) => {
        const team = initial.teams.find((candidate) => candidate.id === id) ?? initial.teams[0];
        return { id: team.id, name: team.name, mine: team.mine };
      }),
      draftPositionKnown: positionKnown,
      teamCountKnown: true,
    };
  }
  // No team is the user's until one is marked: a fresh list has no seat for it that anyone chose.
  // Only a league imported earlier has said how big it is; any other size here is a default.
  const settings = leagueSettingsFromDraft(league);
  if (linkedOf(settings)) {
    return {
      rows: resized([], settings.leagueSize, pickedTeams(initial)),
      draftPositionKnown: false,
      teamCountKnown: true,
    };
  }
  return { rows: [], draftPositionKnown: false, teamCountKnown: false };
}

/**
 * A draft's settings: Angular's `<app-draft-setup>`, whose comment says what they hold, why the
 * league is imported here rather than on the page that picks what to draft against, and why
 * nothing is kept until they are confirmed. Its signals are this component's state and what is
 * worked out from it during render, under their Angular names; its `linkedSignal`s are
 * `useLinkedState`. What the page reads of it (`syncWarning`, `cancelSyncBreak`) is the handle
 * given to `ref`.
 *
 * The teams are reordered by dragging a handle, as Angular's CDK list is: see `DraftOrderList`.
 */
export function DraftSetup({
  initial = null,
  positionKnown = true,
  seedName = 'My Team',
  league,
  syncAvailable = false,
  following = false,
  syncCheck = IDLE,
  openImport = false,
  draftName = null,
  boardSyncedFrom = null,
  onConfirmed,
  onCancelled,
  onSyncCheckRequested,
  ref,
}: DraftSetupProps) {
  const host = useRef<HTMLElement>(null);
  const teamsSelect = useRef<HTMLSelectElement>(null);

  const [opening] = useState(() => openingSetup(initial, positionKnown, league));
  const [rows, setRowsState] = useState<SetupRow[]>(opening.rows);
  // The teams as last set, for the handlers: Angular's signal reads what was set a moment ago, and
  // a held arrow key repeats faster than the list is drawn again.
  const rowsNow = useRef(rows);
  const setRows = (next: SetupRow[]) => {
    rowsNow.current = next;
    setRowsState(next);
  };
  // Whether the user's seat in the list was actually named: by the user marking a team "You", or
  // by a saved setup that already carries one. A fresh setup starts without, since nothing has
  // told this page the seat, and a draft built on the wrong seat is wrong all the way down.
  const [draftPositionKnown, setDraftPositionKnown] = useState(opening.draftPositionKnown);
  // Whether the number of teams was actually named: by the user choosing it, by a league imported
  // here or before, or by a saved setup. A fresh setup with no league starts without, for the
  // seat's reason: a guessed league size ranks the whole board for a league that is not this one.
  const [teamCountKnown, setTeamCountKnown] = useState(opening.teamCountKnown);
  // Set when Start is pressed with the teams or the seat not chosen: the button stays enabled so
  // the user learns what is missing from the field itself, instead of guessing at why a disabled
  // button won't go.
  const [startAttempted, setStartAttempted] = useState(false);
  // The league as edited here, kept apart from the draft's until the setup is confirmed. Its size
  // is not edited as a number: it is the teams below, and is read off them on the way out.
  const [editableLeague, setEditableLeague] = useLinkedState<LeagueSettings>([league], () =>
    leagueSettingsFromDraft(league),
  );
  // The switch as the user left it. A league that refused its draft shows it off without moving
  // it, so switching it on again asks the league once more.
  const [syncWanted, setSyncWanted] = useLinkedState<boolean>([following], () => following);
  // The name as typed. The page's proposal can arrive after the setup opens (it is numbered once
  // the user's drafts are read), and it replaces the field only until the user has typed in it.
  const [nameTyped, setNameTyped] = useState(false);
  const [nameValue, setNameValue] = useLinkedState<string>([draftName], (previous) =>
    previous && nameTyped ? previous.value : (draftName ?? ''),
  );
  /** What a screen reader hears after a team is moved: where it now sits. */
  const [moveAnnouncement, setMoveAnnouncement] = useState('');
  /** The warning shown on Save when a changed order would take the board out of its league's draft. */
  const [syncWarning, setSyncWarning] = useState<FollowedLeague | null>(null);

  const scoresByPoints = editableLeague.scoringType === 'points';
  /** The league the settings were imported from. */
  const linked = linkedOf(editableLeague);
  const followable = followableOf(linked, syncAvailable);
  /** Whether the linked league's draft can be followed here, so the switch has something to do. */
  const syncOffered = followable !== null;
  const syncOn = syncOffered && syncWanted && syncCheck.state !== 'failed';
  const syncChecking = syncOn && syncCheck.state === 'checking';
  /** Why the league's draft cannot be followed, once it has said so. */
  const syncNotice = syncOffered && syncCheck.state === 'failed' ? syncCheck.notice : null;
  /**
   * The league's draft as it answered, while picks are synced from it: what the teams, the seat
   * and the roster are read from instead of set. Null until the league has answered, so nothing
   * is locked on a league nobody has heard from.
   */
  const leagueDraft = syncOn && syncCheck.state === 'ok' ? syncCheck.league : null;
  const locked = leagueDraft !== null;
  /**
   * The linked league's name, which holds what it set: the scoring, the roster and the number of
   * teams stay as imported until the league is disconnected. Only its draft goes further, and
   * only while picks are synced (`locked`): the order and the seat as well.
   */
  const lockedBy = linked?.name ?? null;
  /**
   * Whether the number of teams is the league's. A league that did not report its size leaves the
   * count to the user, so a setup is never stuck on a number nobody can choose.
   */
  const teamsLocked = locked || (lockedBy !== null && teamCountKnown);
  /** The user's seat in the league's draft, or null while the league has not set its order. */
  const leaguePosition = (() => {
    if (!leagueDraft?.orderKnown) {
      return null;
    }
    const seat = leagueDraft.teams.findIndex((team) => team.mine) + 1;
    return seat > 0 ? seat : null;
  })();
  /** The number of teams in the draft, or null while nobody has said. */
  const numTeams = leagueDraft?.teams.length ?? (teamCountKnown ? rows.length : null);
  /** The sizes on offer: none smaller than the user's team and the teams that have picked. */
  const teamCounts = (() => {
    const picked = pickedTeams(initial);
    const kept = rows.filter((row) => row.mine || picked.has(row.id)).length;
    const smallest = Math.max(MIN_TEAMS, kept);
    return Array.from({ length: MAX_TEAMS - smallest + 1 }, (_, i) => smallest + i);
  })();
  /** Whether this is a league's board whose draft order the league has not set yet. */
  const leagueOrderPending = !locked && initial !== null && !positionKnown;
  /**
   * The team marked "You" in the list, or null while no seat is chosen: a league's team that is
   * the user's but sits where the league happened to list it is not marked, since that seat is
   * nobody's choice.
   */
  const markedId = markedIdOf(rows, draftPositionKnown);
  const defaultNames = defaultNamesOf(rows, markedId);
  /**
   * Whether the teams are listed to be named, put in order and one marked as the user's. Once the
   * size is chosen, since the list is that many teams; never while the league owns the teams.
   */
  const orderShown = !locked && teamCountKnown;
  /** The league's own teams in its draft order, while it owns them and has set that order. */
  const leagueOrder = leagueDraft?.orderKnown ? leagueDraft.teams : null;
  const canStart = locked || (teamCountKnown && draftPositionKnown);
  const teamsMissing = startAttempted && !locked && !teamCountKnown;
  // Asked for after the teams: the seats to mark are the teams', so there is none to mark yet.
  const positionMissing = startAttempted && !locked && teamCountKnown && !draftPositionKnown;
  /** Whether the teams or the user's seat differ from a board that is its league's draft. */
  const boardDiverged = (() => {
    if (!initial || !boardSyncedFrom) {
      return false;
    }
    const order = rows.map((row) => row.id);
    return order.length !== initial.order.length || order.some((id, i) => id !== initial.order[i]);
  })();

  useImperativeHandle(
    ref,
    () => ({
      syncWarning: () => syncWarning,
      cancelSyncBreak: () => setSyncWarning(null),
    }),
    [syncWarning],
  );

  // Angular's `afterNextRender` after a team is moved by keyboard: drawing the list again moves
  // the focused handle out of the page and back, which drops its focus.
  const focusHandleOf = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = focusHandleOf.current;
    if (id === null) {
      return;
    }
    focusHandleOf.current = null;
    host.current?.querySelector<HTMLButtonElement>(`.drag-handle[data-team-id="${id}"]`)?.focus();
  });
  // "You" pressed on a seat ahead of the user's team: Angular's `@for` moves only the user's row,
  // so the button pressed keeps the focus, where React's keyed list moves the rows between as
  // well and the browser drops it. Given back only when it was dropped.
  const focusYouOf = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = focusYouOf.current;
    if (id === null) {
      return;
    }
    focusYouOf.current = null;
    if (document.activeElement && document.activeElement !== document.body) {
      return;
    }
    host.current
      ?.querySelector(`.drag-handle[data-team-id="${id}"]`)
      ?.closest('li')
      ?.querySelector<HTMLButtonElement>('.team-you')
      ?.focus();
  });

  /** A minimum as it is typed: set once it is one the box can keep, held to the range when left. */
  function onMinGoalieGamesInput(value: string): void {
    const minGoalieGames = typedWhole(value, GOALIE_GAMES);
    if (minGoalieGames !== null) {
      setEditableLeague({ ...editableLeague, minGoalieGames });
    }
  }

  /** The minimum's box left: its number rounded, held to the range, set and shown. */
  function onMinGoalieGamesLeave(field: HTMLInputElement): void {
    const minGoalieGames = settleWholeField(field, GOALIE_GAMES, editableLeague.minGoalieGames);
    if (minGoalieGames !== null) {
      setEditableLeague({ ...editableLeague, minGoalieGames });
    }
  }

  /**
   * An import: the league's scoring, size and roster, and with them the league the draft can
   * follow. Where it can, syncing picks comes on with the import, since a league is imported into
   * a draft to draft in it; the league is asked for its draft before anything is locked to it.
   */
  function importLeague(next: LeagueSettings, result: YahooSyncResult | EspnSyncResult): void {
    setEditableLeague(next);
    // A league that does not report its size leaves the teams as they were, chosen or not.
    const size = result.settings.leagueSize;
    if (size != null) {
      setTeamCount(size);
    }
    const name = result.leagueName?.trim();
    if (name && draftName !== null && !nameTyped) {
      setNameValue(name);
    }
    // Read off the league just imported, as Angular's signals read it once it is set.
    const nextFollowable = followableOf(linkedOf(next), syncAvailable);
    setSyncWanted(nextFollowable !== null);
    if (nextFollowable) {
      onSyncCheckRequested?.(nextFollowable);
    }
  }

  /**
   * Disconnect league: the settings stay as imported and become the user's, and with the link goes
   * the draft this board could follow. The league's id stays, so the next import starts from it.
   */
  function disconnect(): void {
    setEditableLeague({ ...editableLeague, yahooSync: null, espnSync: null });
  }

  function toggleSync(): void {
    if (syncOn) {
      setSyncWanted(false);
      return;
    }
    setSyncWanted(true);
    if (followable) {
      onSyncCheckRequested?.(followable);
    }
  }

  function onTeamsChange(chosen: string): void {
    if (!chosen) {
      return;
    }
    // The seat is asked for next, and not as an error: nobody has tried to start without it yet.
    setStartAttempted(false);
    setTeamCount(Number(chosen));
  }

  /** Sets the number of teams, as chosen here or as a league reported it. */
  function setTeamCount(count: number): void {
    setRows(resized(rowsNow.current, count, pickedTeams(initial)));
    setTeamCountKnown(true);
  }

  /**
   * "You" pressed on the team at the given seat. With no team of the user's yet, that team becomes
   * theirs, under their name where its field is blank. With one, the user's team moves to the seat
   * and the other teams keep their order around it, as a drag would leave them: a league's team is
   * the user's by the league's word, and only its seat was unknown.
   */
  function setMyPosition(position: number): void {
    const current = rowsNow.current;
    const seat = Math.max(1, Math.min(position, current.length));
    if (current.length === 0) {
      return;
    }
    setDraftPositionKnown(true);
    const mine = current.find((row) => row.mine);
    if (!mine) {
      setRows(
        current.map((row, i) =>
          i === seat - 1 ? { ...row, name: row.name || seedName, mine: true } : row,
        ),
      );
      return;
    }
    const others = current.filter((row) => !row.mine);
    const pressed = current[seat - 1];
    if (pressed !== mine) {
      focusYouOf.current = pressed.id;
    }
    setRows([...others.slice(0, seat - 1), mine, ...others.slice(seat - 1)]);
  }

  function onTeamNameInput(index: number, name: string): void {
    setRows(rowsNow.current.map((row, i) => (i === index ? { ...row, name } : row)));
  }

  function teamHasPicks(id: string): boolean {
    return (initial?.picks ?? []).some((pick) => pick.teamId === id);
  }

  /**
   * Moves a team to another place in the draft order; the teams between shift over by one. Says
   * whether it moved: a team already at the end it is sent to stays, and nothing is drawn again.
   */
  function moveTeam(from: number, to: number): boolean {
    const current = rowsNow.current;
    const target = Math.max(0, Math.min(to, current.length - 1));
    if (from === target || from < 0 || from >= current.length) {
      return false;
    }
    const next = [...current];
    const [moved] = next.splice(from, 1);
    next.splice(target, 0, moved);
    setRows(next);
    setMoveAnnouncement(
      `${nameAt(next, target, draftPositionKnown)} moved to position ${target + 1} of ${next.length}.`,
    );
    return true;
  }

  /** A team dropped by drag (`DraftOrderList`), by the ids of its row and of the row it landed on. */
  function drop(activeId: UniqueIdentifier, overId: UniqueIdentifier): void {
    const current = rowsNow.current;
    moveTeam(
      current.findIndex((row) => row.id === activeId),
      current.findIndex((row) => row.id === overId),
    );
  }

  /**
   * The handle moves its team by keyboard as well as by drag: up and down one place, Home and End
   * to either end. Focus stays on the handle as the team moves, so it can be moved again.
   *
   * <p>The team is found by its id, not by the row's index in the template: a held arrow key
   * repeats faster than the list is drawn again, and a stale index moved the team next to it.
   */
  function onHandleKeydown(event: KeyboardEvent<HTMLButtonElement>, id: string): void {
    const current = rowsNow.current;
    const index = current.findIndex((row) => row.id === id);
    const targets: Partial<Record<string, number>> = {
      ArrowUp: index - 1,
      ArrowDown: index + 1,
      Home: 0,
      End: current.length - 1,
    };
    const target = targets[event.key];
    if (index < 0 || target === undefined) {
      return;
    }
    event.preventDefault();
    // Only a move draws the list again; a handle left asking for the focus would take it at the
    // next draw, from a team name being typed.
    if (moveTeam(index, target)) {
      focusHandleOf.current = id;
    }
  }

  function submit(): void {
    if (syncChecking || bouncedIncomplete()) {
      return;
    }
    if (boardDiverged) {
      setSyncWarning(boardSyncedFrom);
      return;
    }
    emitConfirmed();
  }

  /**
   * "Save it anyway." A board changed by hand needs nothing more: it stops naming the league once
   * it no longer matches its draft. The settings cannot drift from the league at all: they are
   * locked to it until it is disconnected.
   */
  function confirmSyncBreak(): void {
    setSyncWarning(null);
    emitConfirmed();
  }

  /** Sends the user to what is missing, if anything is. True when something was. */
  function bouncedIncomplete(): boolean {
    if (canStart && numTeams !== null) {
      return false;
    }
    setStartAttempted(true);
    const missing = teamCountKnown
      ? host.current?.querySelector<HTMLButtonElement>('.team-you')
      : teamsSelect.current;
    missing?.focus();
    return true;
  }

  function emitConfirmed(): void {
    // Asked again: a board that was locked to its league is the user's to set once the link goes.
    if (bouncedIncomplete() || numTeams === null) {
      return;
    }
    const current = rowsNow.current;
    const teams: DraftTeam[] = current.map((row, index) => ({
      id: row.id,
      name: nameAt(current, index, draftPositionKnown),
      mine: row.mine,
    }));
    const order = current.map((row) => row.id);
    onConfirmed?.({
      draft: { teams, order, picks: initial?.picks ?? [] },
      league: draftSettingsOf({ ...editableLeague, leagueSize: numTeams }),
      // A cleared name keeps the proposal, as an unnamed team keeps "Team N".
      ...(draftName === null ? {} : { name: nameValue.trim() || draftName }),
      follow: locked,
    });
  }

  return (
    <app-draft-setup ref={host} className={styles['host']}>
      <div className={cx('draft-setup')}>
        <h2 id="draft-setup-title">Draft Settings</h2>
        {leagueOrderPending && (
          <p className={cx('setup-hint')}>
            Your league hasn&apos;t set its draft order yet. Set it below to draft by hand.
          </p>
        )}

        {draftName !== null && (
          <div className={cx('setup-field')}>
            <label className={cx('setup-label')} htmlFor="draft-name">
              Draft name
            </label>
            <BoundInput
              value={nameValue}
              id="draft-name"
              className={cx('name-input')}
              type="text"
              maxLength={100}
              onChange={(event) => {
                setNameTyped(true);
                setNameValue(event.target.value);
              }}
            />
          </div>
        )}

        {/* The league comes first: importing it fills in everything below it, and says how much of
            that is left to set by hand. */}
        <section className={cx('setup-section')} aria-labelledby="setup-league-heading">
          <h3 id="setup-league-heading" className={cx('setup-label')}>
            League
          </h3>
          {/* The import itself, not a button that opens it: choosing the platform is the first
              thing the settings ask. */}
          <LeagueSync
            lastSync={editableLeague.yahooSync}
            openOnYahoo={openImport}
            lastEspnLeagueId={editableLeague.lastEspnLeagueId}
            lastEspnSyncedAt={editableLeague.espnSync?.syncedAt ?? null}
            lastEspnLeagueName={editableLeague.espnSync?.leagueName ?? null}
            onYahooSynced={(result) =>
              importLeague(withYahooImport(editableLeague, result), result)
            }
            onEspnSynced={(result) => importLeague(withEspnImport(editableLeague, result), result)}
            onDisconnected={() => disconnect()}
          />

          {linked &&
            (syncOffered ? (
              <>
                <div className={cx('sync-row', syncOn && 'sync-row--on')}>
                  <ToggleSwitch
                    on={syncOn}
                    ariaLabel={'Sync picks from the ' + linked.platform + ' draft'}
                    onToggled={toggleSync}
                  />
                  <span className={cx('sync-text')}>
                    <span className={cx('sync-title')} aria-hidden="true">
                      Autosync draft picks
                    </span>
                  </span>
                </div>
                {/* Keyed apart, as Angular's `@if`/`@else if` makes each line anew. */}
                {syncChecking ? (
                  <p key="checking" className={cx('sync-status')} role="status">
                    <LoadingIndicator
                      variant="inline"
                      label={'Checking the ' + linked.platform + ' draft'}
                    />
                  </p>
                ) : (
                  syncNotice && (
                    <p
                      key="notice"
                      className={cx('sync-status', 'sync-status--warn')}
                      role="status"
                    >
                      <Icon name="alert-triangle" size={14} />
                      <span>{`${syncNotice} Name the teams and set the draft order yourself.`}</span>
                    </p>
                  )
                )}
              </>
            ) : (
              linked.platform === 'ESPN' && (
                // ESPN holds a draft's picks back until it ends, so they can't be synced as they're
                // made: the switch stays, greyed out, and says why beside its name.
                <div className={cx('sync-row', 'sync-row--unavailable')}>
                  <ToggleSwitch
                    on={false}
                    disabled
                    ariaLabel="Sync picks from the ESPN draft, not available on ESPN"
                  />
                  <span className={cx('sync-text')}>
                    <span className={cx('sync-title')} aria-hidden="true">
                      Autosync draft picks
                    </span>
                    <span className={cx('sync-unavailable')} aria-hidden="true">
                      Not available on ESPN
                    </span>
                  </span>
                </div>
              )
            ))}
          {/* A Yahoo league whose draft is not followed here (a finished draft, or the switch off in
              this environment) shows no switch and no note: there is nothing to sync. */}
        </section>

        <section className={cx('setup-section')} aria-labelledby="setup-scoring-heading">
          <h3 id="setup-scoring-heading" className={cx('setup-label')}>
            Scoring
          </h3>
          <LeagueSettingsControls
            settings={editableLeague}
            sizing={false}
            importing={false}
            onSettingsChange={setEditableLeague}
          />
          {scoresByPoints ? (
            <div className={cx('setup-weights')}>
              <StatWeightsEditor
                statWeights={editableLeague.statWeights}
                activeScoringColumns={editableLeague.activeScoringColumns}
                lockedBy={lockedBy}
                onStatWeightsChange={(statWeights: Record<ScoringStatKey, number>) =>
                  setEditableLeague({ ...editableLeague, statWeights })
                }
              />
            </div>
          ) : (
            <div className={cx('setup-goalie-min')}>
              <span className={cx('setup-sublabel')}>
                <label htmlFor="min-goalie-games-input">Minimum goalie games</label>
                <HelpTip
                  label="What the goalie minimum does"
                  text="Goalies projected below this minimum are ranked last."
                />
              </span>
              <BoundInput
                value={editableLeague.minGoalieGames}
                id="min-goalie-games-input"
                className={cx('games-input')}
                type="number"
                min="0"
                max={FULL_SEASON_GAMES}
                onChange={(event) => onMinGoalieGamesInput(event.target.value)}
                onBlur={(event) => onMinGoalieGamesLeave(event.currentTarget)}
              />
            </div>
          )}
        </section>

        <section
          className={cx('setup-section', 'setup-section--last')}
          aria-labelledby="setup-teams-heading"
        >
          <h3 id="setup-teams-heading" className={cx('setup-label')}>
            Teams and roster
          </h3>
          {locked ? (
            <p id="setup-locked-note" className={cx('locked-note')}>
              <Icon name="lock" size={14} />
              <span>
                Autosync is active. Team and roster settings from <strong>{linked?.name}</strong>
                {' will be applied.'}
              </span>
            </p>
          ) : (
            // Angular's `@else if (lockedBy(); as leagueName)`: a league named "" has no note.
            lockedBy && (
              <p id="setup-locked-note" className={cx('locked-note')}>
                <Icon name="lock" size={14} />
                <span>
                  The number of teams and the roster slots come from <strong>{lockedBy}</strong>.
                </span>
              </p>
            )
          )}

          <div className={cx('setup-pair')}>
            <div className={cx('setup-field')}>
              <label className={cx('setup-sublabel')} htmlFor="draft-teams">
                Number of teams
              </label>
              {teamsLocked ? (
                <select
                  key="locked"
                  id="draft-teams"
                  className={cx('setup-select')}
                  disabled
                  aria-describedby="setup-locked-note"
                >
                  <option>{numTeams}</option>
                </select>
              ) : (
                <select
                  key="editable"
                  ref={teamsSelect}
                  id="draft-teams"
                  className={cx('setup-select', teamsMissing && 'invalid')}
                  aria-invalid={teamsMissing}
                  aria-describedby={teamsMissing ? 'draft-teams-error' : undefined}
                  // Angular's `[selected]` on each option: the one shown is always the count set,
                  // or "Select" while there is none.
                  value={numTeams === null ? '' : String(numTeams)}
                  onChange={(event) => onTeamsChange(event.target.value)}
                >
                  {!teamCountKnown && (
                    <option value="" disabled>
                      Select
                    </option>
                  )}
                  {teamCounts.map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          {locked && leaguePosition === null && (
            <Notice className={cx('order-notice')} role="note">
              Your draft position will be available when the draft starts.
            </Notice>
          )}
          {teamsMissing && (
            <p id="draft-teams-error" className={cx('field-error')}>
              Choose the number of teams.
            </p>
          )}

          {/* Every team by name, in its draft order, drawn once the size is chosen. The user's seat
              is the team marked "You", which no team is until the user presses it: a seat nobody
              chose is never shown as theirs. The handle drags a team, and moves it by keyboard
              (arrows, Home, End) where dragging is not an option. */}
          {orderShown ? (
            <div className={cx('setup-field')}>
              <span className={cx('setup-sublabel', 'setup-sublabel--tip')}>
                <span id="draft-order-label">Draft order</span>
                <HelpTip
                  label="How to set the draft order"
                  text="Press You at your draft position; drag teams to reorder."
                />
              </span>
              {/* The error takes the hint's place, over the list and beside the first button,
                  which is where Start sends the focus. */}
              {positionMissing ? (
                <p id="draft-position-error" className={cx('field-error', 'order-hint')}>
                  Press You at your draft position to start the draft.
                </p>
              ) : (
                !draftPositionKnown && (
                  <p className={cx('setup-note', 'order-hint')}>
                    Press <strong>You</strong> at your draft position.
                  </p>
                )
              )}
              <DraftOrderList
                rows={rows}
                markedId={markedId}
                defaultNames={defaultNames}
                draftPositionKnown={draftPositionKnown}
                describedBy={positionMissing ? 'draft-position-error' : undefined}
                teamHasPicks={teamHasPicks}
                onDrop={drop}
                onTeamNameInput={onTeamNameInput}
                onYou={setMyPosition}
                onHandleKeydown={onHandleKeydown}
              />
              <p id="draft-order-keys" className={cx('sr-only')}>
                Use the arrow keys to move the team up or down the order.
              </p>
              <p className={cx('sr-only')} aria-live="polite">
                {moveAnnouncement}
              </p>
            </div>
          ) : (
            leagueOrder && (
              <div className={cx('setup-field')}>
                <span className={cx('setup-sublabel')} id="draft-order-label">
                  Draft order
                </span>
                <ol
                  className={cx('team-list')}
                  aria-labelledby="draft-order-label"
                  aria-describedby="setup-locked-note"
                >
                  {leagueOrder.map((team, i) => (
                    <li key={team.id} className={cx('team-row', team.mine && 'team-row--mine')}>
                      <span className={cx('team-pos')} aria-hidden="true">
                        {i + 1}
                      </span>
                      <span className={cx('team-name', 'team-name--locked')}>{team.name}</span>
                      {team.mine && (
                        <span className={cx('team-badge', 'team-badge--mine')}>You</span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )
          )}

          <div className={cx('setup-field')}>
            <span className={cx('setup-sublabel')}>Roster slots</span>
            <RosterSlotsEditor
              rosterSlots={editableLeague.rosterSlots}
              disabled={lockedBy !== null}
              onRosterSlotsChange={(rosterSlots: RosterSlots) =>
                setEditableLeague({ ...editableLeague, rosterSlots })
              }
            />
          </div>
        </section>

        <div className={cx('setup-actions')}>
          <button type="button" className="btn btn-secondary" onClick={() => onCancelled?.()}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={syncChecking}
            onClick={submit}
          >
            {initial ? 'Save settings' : 'Start draft'}
          </button>
        </div>

        {syncWarning && (
          <SyncWarningDialog
            leagueName={syncWarning.name}
            subject="draft"
            change="the draft order"
            cancelLabel="Go back to the settings"
            confirmLabel="Save anyway"
            onConfirm={confirmSyncBreak}
            onCancelled={() => setSyncWarning(null)}
          />
        )}
      </div>
    </app-draft-setup>
  );
}

/* ---- The draft order, dragged ------------------------------------------------------------------

   Angular's list is CDK drag-drop (`cdkDropList` locked to the y axis, `cdkDrag` on each row,
   `cdkDragHandle` on the grip), with the settings' popup a `cdkScrollable`. This is dnd-kit's
   sortable preset set to do what CDK 22 does by default:

   - a drag starts from the handle only, once the pointer has moved 5 px (CDK's
     `dragStartThreshold`), at once on touch as well (the handle's `touch-action: none`);
   - a copy of the row (the preview, `cdk-drag-preview`) follows the pointer up and down only, above
     everything, while the row itself holds its place in the list at 0.4 opacity
     (`cdk-drag-placeholder`) and the others slide out of its way (`cdk-drop-list-dragging`);
   - the row's place in the list is the row under the pointer, as CDK sorts;
   - on a drop the preview glides into the row's new place over CDK's 200 ms, then the row shows;
   - the popup and the window scroll along when the pointer nears their edge.

   No keyboard dragging: CDK has none, and the handle's own arrow keys (`onHandleKeydown`) move a
   team instead, so dnd-kit's keyboard sensor is left out. Nor dnd-kit's accessibility layer, which
   Angular's list does not have: its attributes are not put on the handle, its announcements say
   nothing (the live region above says where a team went, as Angular's does), and its instructions
   are empty. What it still draws is two empty elements at the end of `<body>` while the list is
   shown, which it gives no way to leave out: a hidden `div#DndDescribedBy-N` and a visually hidden
   `div#DndLiveRegion-N` (`role="status"`, `aria-live="assertive"`) that is never filled. */

const SENSOR_OPTIONS = { activationConstraint: { distance: 5 } };

const MODIFIERS = [restrictToVerticalAxis];

/**
 * CDK's proximity: the last 5% of a scroll container's height starts it scrolling. CDK steps 2 px
 * a frame anywhere in that band; dnd-kit speeds up toward the edge, so this is 2 px a frame halfway
 * in and 4 px at the edge.
 */
const AUTO_SCROLL: DndContextProps['autoScroll'] = {
  threshold: { x: 0.05, y: 0.05 },
  acceleration: 4,
  interval: 16,
};

/** dnd-kit's accessibility layer, silenced: no announcements, no instructions, no focus moved. */
const ACCESSIBILITY: DndContextProps['accessibility'] = {
  announcements: {
    onDragStart: () => undefined,
    onDragOver: () => undefined,
    onDragEnd: () => undefined,
    onDragCancel: () => undefined,
  },
  screenReaderInstructions: { draggable: '' },
  restoreFocus: false,
};

/** Angular's `.cdk-drag-animating`: the preview's glide into place on a drop. */
const DROP_ANIMATION: DropAnimation = {
  duration: 200,
  easing: 'cubic-bezier(0, 0, 0.2, 1)',
  // The row keeps its placeholder look while the preview lands on it, as CDK's placeholder stays
  // until its preview has.
  sideEffects: defaultDropAnimationSideEffects({
    className: { active: styles['cdk-drag-placeholder'] },
  }),
};

/**
 * Angular's `.cdk-drop-list-dragging .team-row:not(.cdk-drag-placeholder)` transition: the other
 * rows sliding out of the dragged one's way. Written with each row's offset, so a drop clears both
 * in the same write (see the stylesheet's note where the rule was).
 */
const SLIDE = 'transform 200ms cubic-bezier(0, 0, 0.2, 1)';

/** CDK's preview: no pointer events, at CDK's z-index of 1000. */
const PREVIEW_STYLE: CSSProperties = { pointerEvents: 'none' };

/**
 * What CDK writes on a drag handle as it takes it on, so a press on it selects nothing, drags no
 * image and flashes no tap highlight on a phone. Cast, as React's types know no `-webkit-user-drag`.
 */
const HANDLE_STYLE: CSSProperties = {
  touchAction: 'none',
  WebkitUserDrag: 'none',
  WebkitTapHighlightColor: 'transparent',
  userSelect: 'none',
} as CSSProperties;

/**
 * CDK sorts by the row under the pointer (`_getItemIndexFromPointerPosition`); dnd-kit's own
 * sortable lists sort by the dragged row's middle. The row whose middle is nearest the pointer is
 * the row under it, the gaps between rows going to the nearer one.
 */
const rowUnderPointer: CollisionDetection = (args) => {
  const pointer = args.pointerCoordinates;
  if (!pointer) {
    return closestCenter(args);
  }
  return closestCenter({
    ...args,
    collisionRect: {
      top: pointer.y,
      bottom: pointer.y,
      left: pointer.x,
      right: pointer.x,
      width: 0,
      height: 0,
    },
  });
};

interface DraftOrderListProps {
  readonly rows: readonly SetupRow[];
  readonly markedId: string | null;
  readonly defaultNames: readonly string[];
  readonly draftPositionKnown: boolean;
  readonly describedBy: string | undefined;
  readonly teamHasPicks: (id: string) => boolean;
  readonly onDrop: (activeId: UniqueIdentifier, overId: UniqueIdentifier) => void;
  readonly onTeamNameInput: (index: number, name: string) => void;
  readonly onYou: (position: number) => void;
  readonly onHandleKeydown: (event: KeyboardEvent<HTMLButtonElement>, id: string) => void;
}

/** The `<ol>` of every team, `cdkDropList` and its `cdkDrag` rows. */
function DraftOrderList({
  rows,
  markedId,
  defaultNames,
  draftPositionKnown,
  describedBy,
  teamHasPicks,
  onDrop,
  onTeamNameInput,
  onYou,
  onHandleKeydown,
}: DraftOrderListProps) {
  const sensors = useSensors(useSensor(PointerSensor, SENSOR_OPTIONS));
  const ids = useMemo(() => rows.map((row) => row.id), [rows]);
  /** The team being dragged, while it is. */
  const [draggingId, setDraggingId] = useState<UniqueIdentifier | null>(null);
  const dragging = draggingId === null ? -1 : rows.findIndex((row) => row.id === draggingId);
  const rowProps = (row: SetupRow, i: number): TeamRowProps => ({
    row,
    index: i,
    mine: row.id === markedId,
    defaultName: defaultNames[i],
    handleLabel: `Move ${row.name.trim() || defaultNames[i] || ''}, position ${i + 1} of ${rows.length}`,
    drafted: teamHasPicks(row.id),
  });

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={rowUnderPointer}
      modifiers={MODIFIERS}
      autoScroll={AUTO_SCROLL}
      accessibility={ACCESSIBILITY}
      onDragStart={({ active }) => {
        // CDK takes the row out to the page's end as the drag starts, which drops the handle's
        // focus: keys after a drag move nothing.
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        setDraggingId(active.id);
      }}
      onDragCancel={() => setDraggingId(null)}
      onDragEnd={({ active, over }) => {
        setDraggingId(null);
        if (over) {
          onDrop(active.id, over.id);
        }
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol
          className={cx(
            'team-list',
            draftPositionKnown && 'team-list--marked',
            draggingId !== null && 'cdk-drop-list-dragging',
          )}
          aria-labelledby="draft-order-label"
          aria-describedby={describedBy}
        >
          {rows.map((row, i) => (
            <SortableTeamRow
              key={row.id}
              {...rowProps(row, i)}
              onNameInput={(name) => onTeamNameInput(i, name)}
              onYou={() => onYou(i + 1)}
              onHandleKeydown={(event) => onHandleKeydown(event, row.id)}
            />
          ))}
        </ol>
      </SortableContext>
      {createPortal(
        <DragOverlay
          wrapperElement="li"
          className={
            dragging < 0
              ? undefined
              : cx(
                  'team-row',
                  rows[dragging].id === markedId && 'team-row--mine',
                  'cdk-drag-preview',
                )
          }
          style={PREVIEW_STYLE}
          zIndex={1000}
          dropAnimation={DROP_ANIMATION}
        >
          {dragging < 0 ? null : <TeamRowContent {...rowProps(rows[dragging], dragging)} />}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}

interface TeamRowProps {
  readonly row: SetupRow;
  readonly index: number;
  readonly mine: boolean;
  readonly defaultName: string;
  readonly handleLabel: string;
  readonly drafted: boolean;
}

interface SortableTeamRowProps extends TeamRowProps {
  readonly onNameInput: (name: string) => void;
  readonly onYou: () => void;
  readonly onHandleKeydown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

/** A team's row in the list: `cdkDrag`, its grip the `cdkDragHandle`. */
function SortableTeamRow({ onNameInput, onYou, onHandleKeydown, ...row }: SortableTeamRowProps) {
  // No transition of dnd-kit's, nor its animation of the rows into place after a drop: the rows
  // slide only while a team is dragged (`SLIDE`), as CDK's do, and the dragged row moves to each
  // new place without one.
  const { setNodeRef, setActivatorNodeRef, listeners, transform, isDragging, isSorting } =
    useSortable({ id: row.row.id, transition: null });
  return (
    <li
      ref={setNodeRef}
      className={cx('team-row', row.mine && 'team-row--mine', isDragging && 'cdk-drag-placeholder')}
      style={
        transform
          ? {
              transform: `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`,
              transition: isSorting && !isDragging ? SLIDE : undefined,
            }
          : undefined
      }
    >
      <TeamRowContent
        {...row}
        onNameInput={onNameInput}
        onYou={onYou}
        // dnd-kit's `listeners` are its sensors' activators, here the pointer sensor's alone
        // (`onPointerDown`); its `attributes` (a role, a tab stop, a description of its keyboard
        // dragging) are left off the button.
        handle={{ ref: setActivatorNodeRef, listeners, onKeyDown: onHandleKeydown }}
      />
    </li>
  );
}

interface TeamRowContentProps extends TeamRowProps {
  /** Absent in the preview, a copy to look at. */
  readonly onNameInput?: (name: string) => void;
  readonly onYou?: () => void;
  readonly handle?: {
    readonly ref: (element: HTMLElement | null) => void;
    readonly listeners: ReturnType<typeof useSortable>['listeners'];
    readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  };
}

/** What a team's row holds, in the list and in the preview that follows the pointer. */
function TeamRowContent({
  row,
  index,
  mine,
  defaultName,
  handleLabel,
  drafted,
  onNameInput,
  onYou,
  handle,
}: TeamRowContentProps) {
  return (
    <>
      <span className={cx('team-pos')} aria-hidden="true">
        {index + 1}
      </span>
      <BoundInput
        value={row.name}
        type="text"
        className={cx('team-name')}
        maxLength={64}
        placeholder={defaultName}
        aria-label={(mine ? 'Your team, draft position ' : 'Team at draft position ') + (index + 1)}
        onChange={(event) => onNameInput?.(event.target.value)}
      />
      {drafted && <span className={cx('team-badge')}>Drafted</span>}
      <button
        type="button"
        className={cx('team-you', mine && 'team-you--on')}
        aria-pressed={mine}
        aria-label={'You draft at position ' + (index + 1)}
        onClick={() => onYou?.()}
      >
        You
      </button>
      <button
        ref={handle?.ref}
        type="button"
        className={cx('drag-handle')}
        style={HANDLE_STYLE}
        data-team-id={row.id}
        aria-label={handleLabel}
        aria-describedby="draft-order-keys"
        {...handle?.listeners}
        onKeyDown={handle?.onKeyDown}
      >
        <Icon name="grip-vertical" size={16} />
      </button>
    </>
  );
}

type BoundInputProps = Readonly<
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { value: string | number }
>;

/**
 * An `<input>` bound as Angular's `[value]` binds one (`useBoundValue`): given its value as it is
 * drawn, again whenever the value changes, and left as typed in between. Its own component, so a
 * field drawn later (the goalie minimum once a league scores by categories) starts from the value
 * rather than empty.
 */
function BoundInput({ value, ...props }: BoundInputProps) {
  const field = useBoundValue<HTMLInputElement>(value);
  return <input ref={field} {...props} />;
}
