import type { DndContextProps, DragEndEvent } from '@dnd-kit/core';
import { act, fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { DraftSettings } from '../../../../src/app/api/models/draft-settings';
import type { DraftState } from '../../../../src/app/api/models/draft-state';
import type { LeagueDraftResponse } from '../../../../src/app/api/models/league-draft-response';
import type { LeagueProjectionSettingsResponse } from '../../../../src/app/api/models/league-projection-settings-response';
import type { RosterSlots } from '../../../../src/app/api/models/roster-slots';
import type { FollowedLeague } from '../../../../src/app/draft-mode/league-draft-follow';
import type { LeagueSettings } from '../../../../src/app/shared/league-settings/league-settings';
import {
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_STAT_WEIGHTS,
} from '../../../../src/app/draft-projection/projection-defaults';
import type { LeagueSettingsControlsProps } from '../../../shared/league-settings-controls/league-settings-controls';
import type { LeagueSyncProps } from '../../../shared/league-sync/league-sync';
import type { RosterSlotsEditorProps } from '../../../shared/roster-slots-editor/roster-slots-editor';
import type { StatWeightsEditorProps } from '../../../shared/stat-weights-editor/stat-weights-editor';
import type { ToggleSwitchProps } from '../../../shared/toggle-switch/toggle-switch';
import type { DraftSetupHandle, DraftSetupProps, DraftSetupResult } from './draft-setup';

// Angular's draft-setup.spec.ts, case for case. Its `component.x()` reads are what the settings
// draw: the teams select, the rows of the order, the notes and the live region. Its calls are
// what a user does: choose in the teams select (`setTeamCount`, `removeTeam`), press You
// (`setMyPosition`), type, press Save (`submit`). Its mocked children are stand-ins that keep the
// props the settings last handed them, and are called as Angular's spec calls the methods they
// feed: the league import (`applyYahoo`, `applyEspn`, `disconnect`), the scoring controls
// (`setLeague`), the weights (`setStatWeights`) and the sync switch (`toggleSync`). A drop
// (`drop`) is the drag's own end as dnd-kit reports it to `DndContext`, which the stand-in for
// `@dnd-kit/core` keeps; the pointer drag itself has a case of its own at the end.

const mocks = vi.hoisted(() => ({
  leagueSync: { current: null as LeagueSyncProps | null },
  controls: { current: null as LeagueSettingsControlsProps | null },
  weights: { current: null as StatWeightsEditorProps | null },
  roster: { current: null as RosterSlotsEditorProps | null },
  toggle: { current: null as ToggleSwitchProps | null },
  dnd: { current: null as DndContextProps | null },
}));

vi.mock('../../../shared/league-sync/league-sync', () => ({
  LeagueSync: (props: LeagueSyncProps) => {
    mocks.leagueSync.current = props;
    return <app-league-sync />;
  },
}));

vi.mock('../../../shared/league-settings-controls/league-settings-controls', () => ({
  LeagueSettingsControls: (props: LeagueSettingsControlsProps) => {
    mocks.controls.current = props;
    return <app-league-settings-controls />;
  },
}));

vi.mock('../../../shared/stat-weights-editor/stat-weights-editor', () => ({
  StatWeightsEditor: (props: StatWeightsEditorProps) => {
    mocks.weights.current = props;
    return <app-stat-weights-editor />;
  },
}));

vi.mock('../../../shared/roster-slots-editor/roster-slots-editor', () => ({
  RosterSlotsEditor: (props: RosterSlotsEditorProps) => {
    mocks.roster.current = props;
    return <app-roster-slots-editor />;
  },
}));

vi.mock('../../../shared/toggle-switch/toggle-switch', () => ({
  ToggleSwitch: (props: ToggleSwitchProps) => {
    mocks.toggle.current = props;
    return <app-toggle-switch />;
  },
}));

// The real drag, with what it hands `DndContext` kept, so a case can end a drag as dnd-kit does.
vi.mock('@dnd-kit/core', async (original) => {
  const actual = await original<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      mocks.dnd.current = props;
      return <actual.DndContext {...props} />;
    },
  };
});

const { DraftSetup } = await import('./draft-setup');
const { PointerSensor } = await import('@dnd-kit/core');

describe('DraftSetup', () => {
  /** A 12-team points league, as a draft stores it. */
  const leagueWith = (change: Partial<DraftSettings> = {}): DraftSettings => ({
    scoringType: 'points',
    statWeights: { ...DEFAULT_STAT_WEIGHTS },
    activeScoringColumns: ['goals', 'assists'],
    activeUtilityColumns: [],
    leagueSize: 12,
    rosterSlots: DEFAULT_ROSTER_SLOTS,
    minGoalieGames: 30,
    ...change,
  });

  /** The settings drawn, with what they hand the page kept. */
  function mount(props: Partial<DraftSetupProps> = {}) {
    let emitted: DraftSetupResult | undefined;
    let cancelled = false;
    const asked: FollowedLeague[] = [];
    const handle = createRef<DraftSetupHandle>();
    let current: DraftSetupProps = {
      initial: null,
      seedName: 'My Team',
      league: leagueWith(),
      onConfirmed: (result) => {
        emitted = result;
      },
      onCancelled: () => {
        cancelled = true;
      },
      onSyncCheckRequested: (league) => asked.push(league),
      ref: handle,
      ...props,
    };
    const view = render(<DraftSetup {...current} />);
    return {
      element: view.container,
      emitted: () => emitted,
      cancelled: () => cancelled,
      asked,
      handle,
      /** New inputs from the page, the league object and the rest kept as they were. */
      rerender: (change: Partial<DraftSetupProps>) => {
        current = { ...current, ...change };
        view.rerender(<DraftSetup {...current} />);
      },
    };
  }

  // What Angular's spec reads off the component, read off what the settings draw.
  const teamsSelect = (element: HTMLElement) =>
    element.querySelector<HTMLSelectElement>('#draft-teams')!;
  /** The number of teams the select shows, or null while it shows "Select". */
  const numTeams = (element: HTMLElement): number | null => {
    const select = teamsSelect(element);
    const shown = select.disabled ? select.options[0]?.textContent : select.value;
    return shown ? Number(shown) : null;
  };
  const rowsOf = (element: HTMLElement) => [
    ...element.querySelectorAll<HTMLLIElement>('.team-row'),
  ];
  const idsOf = (element: HTMLElement) =>
    [...element.querySelectorAll<HTMLButtonElement>('.drag-handle')].map(
      (handle) => handle.dataset['teamId'],
    );
  const namesOf = (element: HTMLElement) =>
    [...element.querySelectorAll<HTMLInputElement>('input.team-name')].map((field) => field.value);
  /** The user's seat as marked, 0 where no team is. */
  const myPosition = (element: HTMLElement) =>
    rowsOf(element).findIndex((row) => row.classList.contains('team-row--mine')) + 1;
  const othersOf = (element: HTMLElement) =>
    rowsOf(element)
      .filter((row) => !row.classList.contains('team-row--mine'))
      .map((row) => row.querySelector<HTMLButtonElement>('.drag-handle')?.dataset['teamId']);
  /** Whether a seat has been chosen: the list then lets the other You buttons step back. */
  const draftPositionKnown = (element: HTMLElement) =>
    element.querySelector('.team-list')?.classList.contains('team-list--marked') ?? false;
  const announcement = (element: HTMLElement) =>
    element.querySelector('[aria-live="polite"]')?.textContent;
  const locked = (element: HTMLElement) =>
    element.querySelector('.locked-note')?.textContent?.includes('Autosync is active') ?? false;
  const scoring = () => mocks.controls.current!.settings;

  // What Angular's spec calls on the component, done as the user does it.
  const chooseTeams = (element: HTMLElement, count: number) =>
    fireEvent.change(teamsSelect(element), { target: { value: String(count) } });
  const pressYou = (element: HTMLElement, seat: number) =>
    fireEvent.click(element.querySelectorAll<HTMLButtonElement>('.team-you')[seat - 1]);
  const submit = (element: HTMLElement) =>
    fireEvent.click(element.querySelector<HTMLButtonElement>('.btn-primary')!);
  const typeIn = (field: HTMLInputElement, value: string) =>
    fireEvent.change(field, { target: { value } });
  const setLeague = (change: Partial<LeagueSettings>) =>
    act(() => mocks.controls.current!.onSettingsChange!({ ...scoring(), ...change }));
  const setStatWeights = (goals: number) =>
    act(() =>
      mocks.weights.current!.onStatWeightsChange!({
        ...mocks.weights.current!.statWeights,
        goals,
      }),
    );
  const toggleSync = () => act(() => mocks.toggle.current?.onToggled?.());
  const drop = (activeId: string | undefined, overId: string | undefined) =>
    act(() =>
      mocks.dnd.current!.onDragEnd!({
        active: { id: activeId },
        over: { id: overId },
      } as unknown as DragEndEvent),
    );

  /** A setup with the number of teams chosen, which a fresh one opens without. */
  function renderSetup(league: DraftSettings = leagueWith(), teams: number | null = 12) {
    const setup = mount({ initial: null, seedName: 'My Team', league });
    if (teams !== null) {
      chooseTeams(setup.element, teams);
    }
    return setup;
  }

  /** What a league answers an import with, as big as said. */
  const importOf = (leagueSize: number | undefined): LeagueProjectionSettingsResponse => ({
    scoringType: 'points',
    activeScoringColumns: ['goals', 'assists'],
    activeUtilityColumns: [],
    leagueSize,
    rosterSlots: DEFAULT_ROSTER_SLOTS,
    unsupportedRosterCodes: [],
    unsupportedStats: [],
  });

  const applyYahoo = (result: Parameters<NonNullable<LeagueSyncProps['onYahooSynced']>>[0]) =>
    act(() => mocks.leagueSync.current!.onYahooSynced!(result));
  const applyEspn = (result: Parameters<NonNullable<LeagueSyncProps['onEspnSynced']>>[0]) =>
    act(() => mocks.leagueSync.current!.onEspnSynced!(result));
  const disconnect = () => act(() => mocks.leagueSync.current!.onDisconnected!('button'));

  /** A league's board, taken before the league set its draft order: its team list, unordered. */
  const leagueBoard: DraftState = {
    teams: [
      { id: '465.l.9.t.2', name: 'Bravo', mine: false },
      { id: '465.l.9.t.1', name: 'Alpha', mine: true },
      { id: '465.l.9.t.3', name: 'Charlie', mine: false },
    ],
    order: ['465.l.9.t.2', '465.l.9.t.1', '465.l.9.t.3'],
    picks: [],
    following: true,
  };

  it('starts on no number of teams, and no team of yours', () => {
    const { element } = renderSetup(leagueWith(), null);

    expect(teamsSelect(element).querySelector('option[value=""]')?.textContent).toBe('Select');
    expect(numTeams(element)).toBeNull();
    expect(rowsOf(element)).toEqual([]);
  });

  // The size a projection carries may be nothing but its default, so it is not taken as chosen.
  it('does not take the team count from a league nobody imported', () => {
    const { element } = renderSetup(leagueWith({ leagueSize: 8 }), null);

    expect(numTeams(element)).toBeNull();
  });

  it('takes the team count of a league imported earlier', () => {
    const { element } = renderSetup(
      leagueWith({
        leagueSize: 8,
        yahooSync: { leagueName: 'Beer League', leagueKey: '465.l.9', syncedAt: 'then' },
      }),
      null,
    );

    expect(numTeams(element)).toEqual(8);
    expect(element.querySelector('.team-row--mine')).toBeNull();
  });

  it('sets the number of teams to the one chosen, up or down', () => {
    const { element } = renderSetup();
    pressYou(element, 12);

    chooseTeams(element, 14);
    expect(numTeams(element)).toEqual(14);

    chooseTeams(element, 10);
    expect(numTeams(element)).toEqual(10);
    expect(element.querySelectorAll('.team-row--mine').length).toEqual(1);
  });

  it('will not start the draft until the number of teams is chosen, and asks for it first', () => {
    const { element, emitted } = mount({
      initial: null,
      seedName: 'My Team',
      league: leagueWith(),
    });
    const teams = teamsSelect(element);
    const start = element.querySelector<HTMLButtonElement>('.btn-primary')!;

    expect(element.querySelector('#draft-teams option:checked')?.textContent).toContain('Select');
    // No teams, no seats to offer.
    expect(element.querySelector('.team-you')).toBeNull();

    fireEvent.click(start);

    expect(emitted()).toBeUndefined();
    expect(element.querySelector('.field-error')?.textContent).toContain(
      'Choose the number of teams',
    );
    expect(teams.getAttribute('aria-invalid')).toBe('true');
    expect(teams.getAttribute('aria-describedby')).toBe('draft-teams-error');
    expect(document.activeElement).toBe(teams);

    fireEvent.change(teams, { target: { value: '10' } });

    expect(element.querySelector('.field-error')).toBeNull();
    const seats = element.querySelectorAll<HTMLButtonElement>('.team-you');
    expect(seats.length).toBe(10);

    fireEvent.click(seats[3]);
    fireEvent.click(start);
    expect(emitted()?.draft.teams.length).toBe(10);
    expect(emitted()?.league.leagueSize).toBe(10);
  });

  it('offers no size smaller than the teams that have picked', () => {
    const { element } = mount({
      initial: {
        teams: [
          { id: 'team-me', name: 'My Team', mine: true },
          { id: 'team-1', name: 'Team 1', mine: false },
          { id: 'team-2', name: 'Team 2', mine: false },
          { id: 'team-3', name: 'Team 3', mine: false },
        ],
        order: ['team-me', 'team-1', 'team-2', 'team-3'],
        picks: [
          { playerId: 1, teamId: 'team-2' },
          { playerId: 2, teamId: 'team-3' },
        ],
      },
      seedName: 'My Team',
      league: leagueWith({ leagueSize: 4 }),
    });

    expect(numTeams(element)).toEqual(4);
    expect(teamsSelect(element).options[0].value).toEqual('3');
  });

  it('makes the team at the seat pressed yours, and under your name where it had none', () => {
    const { element } = renderSetup();
    const ids = idsOf(element);

    pressYou(element, 3);

    expect(myPosition(element)).toEqual(3);
    expect(idsOf(element)).toEqual(ids);
    expect(namesOf(element)[2]).toEqual('My Team');
    expect(element.querySelectorAll('.team-row--mine').length).toEqual(1);
  });

  it('moves your team to the seat pressed next, keeping the others in order', () => {
    const { element } = renderSetup();
    pressYou(element, 1);
    const others = othersOf(element);

    pressYou(element, 5);

    expect(myPosition(element)).toEqual(5);
    expect(othersOf(element)).toEqual(others);

    // Angular's asks for seat 99 and gets the last; the last is the furthest a press can ask for.
    pressYou(element, 12);
    expect(myPosition(element)).toEqual(12);
  });

  it('names the other teams by number, and your team by its own name', () => {
    const { element, emitted } = renderSetup();
    pressYou(element, 2);

    submit(element);

    const names = emitted()?.draft.order.map(
      (id) => emitted()?.draft.teams.find((team) => team.id === id)?.name,
    );
    expect(names?.slice(0, 4)).toEqual(['Team 1', 'My Team', 'Team 2', 'Team 3']);
  });

  it('keeps your seat when a team is removed from behind it', () => {
    const { element } = renderSetup();
    pressYou(element, 12);

    chooseTeams(element, 11);

    expect(numTeams(element)).toEqual(11);
    expect(myPosition(element)).toEqual(11);
  });

  // A draft no league is telling about: only the user knows who is in it and in what order.
  describe('the teams in their draft order', () => {
    /** A fresh setup with the size and the seat chosen, drawn. */
    function renderList(teams = 4, seat = 2) {
      const setup = mount({ initial: null, seedName: 'Puck Luck', league: leagueWith() });
      chooseTeams(setup.element, teams);
      pressYou(setup.element, seat);
      return setup;
    }

    const orderedNames = (result: DraftSetupResult | undefined) =>
      result?.draft.order.map((id) => result.draft.teams.find((team) => team.id === id)?.name);

    it('is listed once the number of teams is chosen, with no team yours until pressed', () => {
      const { element } = mount({ initial: null, seedName: 'My Team', league: leagueWith() });
      expect(element.querySelector('.team-list')).toBeNull();

      chooseTeams(element, 4);
      const rows = () => rowsOf(element);
      expect(rows().length).toBe(4);
      // Your team would sit in a seat nobody chose.
      expect(element.querySelector('.team-row--mine')).toBeNull();
      expect(element.querySelector('[aria-pressed="true"]')).toBeNull();
      expect(element.querySelector('.order-hint')?.textContent).toContain('Press You');
      expect(
        rows().map((row) => row.querySelector<HTMLInputElement>('.team-name')?.placeholder),
      ).toEqual(['Team 1', 'Team 2', 'Team 3', 'Team 4']);

      fireEvent.click(rows()[2].querySelector<HTMLButtonElement>('.team-you')!);
      expect(rows()[2].classList).toContain('team-row--mine');
      expect(rows()[2].querySelector('.team-you')?.getAttribute('aria-pressed')).toBe('true');
      expect(element.querySelectorAll('[aria-pressed="true"]').length).toBe(1);
      expect(element.querySelector('.order-hint')).toBeNull();

      // Pressed on another team, yours moves there and the others close up around it.
      fireEvent.click(rows()[0].querySelector<HTMLButtonElement>('.team-you')!);
      expect(myPosition(element)).toBe(1);
      expect(rows()[0].querySelector<HTMLInputElement>('.team-name')?.value).toBe('My Team');
      expect(element.querySelectorAll('[aria-pressed="true"]').length).toBe(1);
    });

    it('shows each blank field the name it will be saved as', () => {
      const { element } = renderList(4, 2);

      const fields = [...element.querySelectorAll<HTMLInputElement>('.team-name')];
      expect(fields.map((field) => field.value)).toEqual(['', 'Puck Luck', '', '']);
      expect(fields.map((field) => field.placeholder)).toEqual([
        'Team 1',
        'My Team',
        'Team 2',
        'Team 3',
      ]);
      expect(fields[1].getAttribute('aria-label')).toBe('Your team, draft position 2');
    });

    it('saves the names typed, and the blank ones as "Team N"', () => {
      const { element, emitted } = renderList(4, 2);
      const fields = element.querySelectorAll<HTMLInputElement>('.team-name');

      typeIn(fields[0], 'Ice Holes');
      typeIn(fields[3], '  Beer Leaguers ');
      submit(element);

      expect(orderedNames(emitted())).toEqual([
        'Ice Holes',
        'Puck Luck',
        'Team 2',
        'Beer Leaguers',
      ]);
      expect(
        emitted()
          ?.draft.teams.filter((team) => team.mine)
          .map((team) => team.name),
      ).toEqual(['Puck Luck']);
    });

    it('reorders the teams by drag, and your draft position follows your team', () => {
      const { element, emitted } = renderList(4, 2);
      const ids = idsOf(element);

      // Angular's `drop({ previousIndex: 1, currentIndex: 3 })`: the second team let go on the fourth.
      drop(ids[1], ids[3]);

      expect(idsOf(element)).toEqual([ids[0], ids[2], ids[3], ids[1]]);
      expect(myPosition(element)).toBe(4);
      expect(announcement(element)).toBe('Puck Luck moved to position 4 of 4.');
      submit(element);
      expect(emitted()?.draft.order).toEqual([ids[0], ids[2], ids[3], ids[1]]);
    });

    it('moves a team by keyboard from its handle, and keeps the focus on it', () => {
      const { element } = renderList(4, 2);
      const moved = idsOf(element)[0];
      const handle = () =>
        element.querySelector<HTMLButtonElement>(`.drag-handle[data-team-id="${moved}"]`)!;
      handle().focus();

      fireEvent.keyDown(handle(), { key: 'ArrowDown' });

      expect(idsOf(element)[1]).toBe(moved);
      expect(myPosition(element)).toBe(1);
      expect(document.activeElement).toBe(handle());
      expect(handle().getAttribute('aria-label')).toBe('Move Team 1, position 2 of 4');

      fireEvent.keyDown(handle(), { key: 'End' });
      expect(idsOf(element)[3]).toBe(moved);

      fireEvent.keyDown(handle(), { key: 'Home' });
      expect(idsOf(element)[0]).toBe(moved);

      // A held key repeats before the list is drawn again: each press still moves the same team.
      act(() => {
        handle().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        handle().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      });
      expect(idsOf(element)[2]).toBe(moved);
      fireEvent.keyDown(handle(), { key: 'Home' });

      // Already at the top: nothing moves, and nothing is said. (Angular's clears the live region
      // first; nothing here can, so the region is to keep what it last said, unsaid again.)
      const said = announcement(element);
      fireEvent.keyDown(handle(), { key: 'ArrowUp' });
      expect(idsOf(element)[0]).toBe(moved);
      expect(announcement(element)).toBe(said);
    });

    it("keeps an existing draft's teams and names, and marks the teams that have picked", () => {
      const { element, emitted } = mount({
        initial: {
          teams: [
            { id: 'team-me', name: 'Puck Luck', mine: true },
            { id: 'team-1', name: 'Ice Holes', mine: false },
            { id: 'team-2', name: 'Team 2', mine: false },
          ],
          order: ['team-1', 'team-me', 'team-2'],
          picks: [{ playerId: 1, teamId: 'team-1' }],
        },
        seedName: 'My Team',
        league: leagueWith({ leagueSize: 3 }),
      });

      const rows = rowsOf(element);
      expect(rows.map((row) => row.querySelector<HTMLInputElement>('.team-name')?.value)).toEqual([
        'Ice Holes',
        'Puck Luck',
        'Team 2',
      ]);
      expect(rows[0].querySelector('.team-badge')?.textContent?.trim()).toBe('Drafted');
      expect(rows[2].querySelector('.team-badge')).toBeNull();
      expect(rows[1].querySelector('.team-you')?.getAttribute('aria-pressed')).toBe('true');

      submit(element);
      expect(emitted()?.draft.teams).toEqual([
        { id: 'team-1', name: 'Ice Holes', mine: false },
        { id: 'team-me', name: 'Puck Luck', mine: true },
        { id: 'team-2', name: 'Team 2', mine: false },
      ]);
      expect(emitted()?.draft.picks).toEqual([{ playerId: 1, teamId: 'team-1' }]);
    });

    it('keeps the names typed when the number of teams grows, and drops from the end', () => {
      const { element } = renderList(3, 1);
      typeIn(element.querySelectorAll<HTMLInputElement>('.team-name')[1], 'Ice Holes');

      chooseTeams(element, 5);
      expect(namesOf(element)).toEqual(['Puck Luck', 'Ice Holes', '', '', '']);

      chooseTeams(element, 2);
      expect(namesOf(element)).toEqual(['Puck Luck', 'Ice Holes']);
    });

    // React's own: what the port had to rebuild around CDK's list.

    it('keeps the focus on a handle whose team moved up, past the row drawn above it', () => {
      const { element } = renderList(4, 2);
      const moved = idsOf(element)[3];
      const handle = () =>
        element.querySelector<HTMLButtonElement>(`.drag-handle[data-team-id="${moved}"]`)!;
      handle().focus();

      fireEvent.keyDown(handle(), { key: 'ArrowUp' });

      expect(idsOf(element)[2]).toBe(moved);
      expect(document.activeElement).toBe(handle());
      // A blank team is named by its place among the others, as Angular's is: "Team 3" moved
      // ahead of Team 2 is said as the name it now shows.
      expect(announcement(element)).toBe('Team 2 moved to position 3 of 4.');
      expect(handle().getAttribute('aria-label')).toBe('Move Team 2, position 3 of 4');
    });

    it('leaves the focus where it goes after a key that moves nothing', () => {
      const { element } = renderList(4, 2);
      const top = idsOf(element)[0];
      const handle = element.querySelector<HTMLButtonElement>(
        `.drag-handle[data-team-id="${top}"]`,
      )!;
      handle.focus();

      // Already at the top: nothing moves, so nothing is drawn and no focus is asked for.
      fireEvent.keyDown(handle, { key: 'ArrowUp' });
      const name = element.querySelectorAll<HTMLInputElement>('.team-name')[2];
      name.focus();
      typeIn(name, 'Ice Holes');

      expect(document.activeElement).toBe(name);
    });

    // jsdom keeps the focus on a moved element where Chromium drops it, so this holds the result
    // only; the browser's side is checked by hand (the PR's side-by-side).
    it('keeps the focus on You pressed on a seat ahead of your team, as the rows move round it', () => {
      const { element } = renderList(4, 2);
      const pressedRow = rowsOf(element)[0];
      const pressed = pressedRow.querySelector<HTMLButtonElement>('.team-you')!;
      pressed.focus();

      fireEvent.click(pressed);

      expect(myPosition(element)).toBe(1);
      expect(document.activeElement?.closest('li')).toBe(pressedRow);
      expect(document.activeElement).toBe(pressedRow.querySelector('.team-you'));
    });

    it('drags no team by keyboard: the only keys are its own, and dnd-kit says nothing on the handle', () => {
      const { element } = renderList(4, 2);
      const ids = idsOf(element);
      const handle = element.querySelector<HTMLButtonElement>('.drag-handle')!;

      // The pointer alone: dnd-kit's keyboard sensor is left out, as CDK has none.
      expect(mocks.dnd.current?.sensors?.map((sensor) => sensor.sensor)).toEqual([PointerSensor]);
      // None of dnd-kit's attributes: the handle is the button Angular's is.
      expect(handle.getAttribute('role')).toBeNull();
      expect(handle.getAttribute('tabindex')).toBeNull();
      expect(handle.getAttribute('aria-roledescription')).toBeNull();
      expect(handle.getAttribute('aria-pressed')).toBeNull();
      expect(handle.getAttribute('aria-disabled')).toBeNull();
      expect(handle.getAttribute('aria-describedby')).toBe('draft-order-keys');

      handle.focus();
      fireEvent.keyDown(handle, { key: ' ' });
      fireEvent.keyDown(handle, { key: 'Enter' });
      fireEvent.keyDown(handle, { key: 'ArrowRight' });

      expect(idsOf(element)).toEqual(ids);
      expect(element.querySelector('.team-list')?.classList).not.toContain(
        'cdk-drop-list-dragging',
      );
      expect(announcement(element)).toBe('');
    });

    it('drags a team by its handle once the pointer has moved past 5px, and says where it went', async () => {
      const { element, emitted } = renderList(4, 2);
      const ids = idsOf(element);
      // Four rows 36px high, 4px apart, as jsdom lays out none.
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const index = rowsOf(element).indexOf(this as HTMLLIElement);
        const top = index < 0 ? 0 : index * 40;
        const height = index < 0 ? 0 : 36;
        const width = index < 0 ? 0 : 300;
        return {
          x: 0,
          y: top,
          top,
          left: 0,
          width,
          height,
          right: width,
          bottom: top + height,
          toJSON: () => ({}),
        };
      });
      const list = element.querySelector('.team-list')!;
      const handle = element.querySelectorAll<HTMLButtonElement>('.drag-handle')[1];

      fireEvent.pointerDown(handle, { isPrimary: true, button: 0, clientX: 280, clientY: 58 });
      fireEvent.pointerMove(document, { clientX: 280, clientY: 61 });
      // 3px: still a press.
      expect(list.classList).not.toContain('cdk-drop-list-dragging');

      fireEvent.pointerMove(document, { clientX: 280, clientY: 64 });
      expect(list.classList).toContain('cdk-drop-list-dragging');
      expect(rowsOf(element)[1].classList).toContain('cdk-drag-placeholder');
      const preview = document.body.querySelector<HTMLLIElement>('li.cdk-drag-preview');
      expect(preview?.parentElement?.closest('app-draft-setup')).toBeNull();
      expect(preview?.querySelector<HTMLInputElement>('.team-name')?.value).toBe('Puck Luck');

      // Over the fourth row: the two between slide up out of its way, the row itself does not slide.
      fireEvent.pointerMove(document, { clientX: 280, clientY: 150 });
      const slides = () => rowsOf(element).map((row) => row.style.transition);
      expect(slides()[2]).toContain('200ms');
      expect(slides()[3]).toContain('200ms');
      expect(slides()[1]).toBe('');
      // And let go: every row stops sliding as it takes its place.
      fireEvent.pointerUp(document, { clientX: 280, clientY: 150 });

      expect(list.classList).not.toContain('cdk-drop-list-dragging');
      expect(slides()).toEqual(['', '', '', '']);
      expect(idsOf(element)).toEqual([ids[0], ids[2], ids[3], ids[1]]);
      expect(announcement(element)).toBe('Puck Luck moved to position 4 of 4.');
      // dnd-kit's own live region says nothing of it.
      const theirs = [...document.body.querySelectorAll('[id^="DndLiveRegion"]')];
      expect(theirs.map((region) => region.textContent)).toEqual(theirs.map(() => ''));
      // dnd-kit swallows the clicks of the next 50ms, so the drop's own pointerup clicks nothing.
      await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
      submit(element);
      expect(emitted()?.draft.order).toEqual([ids[0], ids[2], ids[3], ids[1]]);
    });
  });

  it('emits the draft and its league on submit', () => {
    const { element, emitted } = renderSetup();
    pressYou(element, 1);

    submit(element);

    expect(emitted()?.draft.teams.length).toEqual(12);
    expect(emitted()?.draft.order.length).toEqual(12);
    expect(emitted()?.draft.teams.filter((team) => team.mine).length).toEqual(1);
    expect(emitted()?.draft.picks).toEqual([]);
    expect(emitted()?.league).toEqual(leagueWith());
  });

  it('emits the roster slots it was given', () => {
    const custom: RosterSlots = { c: 3, lw: 3, rw: 3, w: 0, f: 0, d: 5, util: 1, bn: 2, g: 2 };
    const { element, emitted } = renderSetup(leagueWith({ rosterSlots: custom }));
    pressYou(element, 1);

    submit(element);

    expect(emitted()?.league.rosterSlots).toEqual(custom);
  });

  describe('the league', () => {
    // One number, not two: the size the board is ranked by is the teams it seats.
    it('is as big as the teams set up', () => {
      const { element, emitted } = renderSetup();
      pressYou(element, 1);

      chooseTeams(element, 13);
      submit(element);

      expect(emitted()?.draft.teams.length).toEqual(13);
      expect(emitted()?.league.leagueSize).toEqual(13);
    });

    it('scores the way it was set here', () => {
      const { element, emitted } = renderSetup();
      pressYou(element, 1);

      // The weights first: their editor is drawn for a points league only, so Angular's order
      // (scoring type, then weights) would set them from an editor no longer on the page.
      setStatWeights(6);
      setLeague({ scoringType: 'category' });
      submit(element);

      expect(emitted()?.league.scoringType).toEqual('category');
      expect(emitted()?.league.statWeights['goals']).toEqual(6);
    });

    it('sets the goalie minimum in the scoring section of a category league only', () => {
      const { element, emitted } = mount({
        initial: null,
        seedName: 'My Team',
        league: leagueWith(),
      });
      const field = () => element.querySelector<HTMLInputElement>('#min-goalie-games-input');
      expect(field()).toBeNull();

      setLeague({ scoringType: 'category' });
      expect(field()).not.toBeNull();
      // Drawn after the settings opened, it still starts from the league's minimum.
      expect(field()?.value).toBe('30');

      typeIn(field()!, '99');
      fireEvent.blur(field()!);
      chooseTeams(element, 12);
      pressYou(element, 1);
      submit(element);

      expect(emitted()?.league.minGoalieGames).toEqual(84);
    });

    it('keeps a goalie minimum as it is typed, and holds it to the season only once it is left', () => {
      const { element, emitted } = mount({
        initial: null,
        seedName: 'My Team',
        league: leagueWith({ scoringType: 'category' }),
      });
      const field = () => element.querySelector<HTMLInputElement>('#min-goalie-games-input')!;

      // A number in range is set as it is typed; one past the season stays as typed.
      typeIn(field(), '8');
      typeIn(field(), '85');
      expect(field().value).toBe('85');
      fireEvent.blur(field());
      expect(field().value).toBe('84');

      // Text that is no number yet sets nothing, and the box shows the minimum again when left.
      typeIn(field(), '');
      fireEvent.blur(field());
      expect(field().value).toBe('84');

      chooseTeams(element, 12);
      pressYou(element, 1);
      submit(element);
      expect(emitted()?.league.minGoalieGames).toEqual(84);
    });

    it('takes the size of a league imported here', () => {
      const { element } = renderSetup(leagueWith(), null);

      applyYahoo({ settings: importOf(8), leagueName: 'Beer League', leagueKey: '465.l.9' });

      expect(numTeams(element)).toEqual(8);
      // The league said how big it is, not where the user sits.
      expect(draftPositionKnown(element)).toBe(false);
      expect(element.querySelector('.order-hint')?.textContent).toContain('Press You');
    });

    it('keeps the teams that have picked when an import makes the league smaller', () => {
      const { element } = mount({
        initial: {
          teams: [
            { id: 'team-me', name: 'My Team', mine: true },
            { id: 'team-1', name: 'Team 1', mine: false },
            { id: 'team-2', name: 'Team 2', mine: false },
          ],
          order: ['team-me', 'team-1', 'team-2'],
          picks: [{ playerId: 1, teamId: 'team-2' }],
        },
        seedName: 'My Team',
        league: leagueWith({ leagueSize: 3 }),
      });

      applyYahoo({ settings: importOf(2), leagueName: 'Beer League', leagueKey: '465.l.9' });

      expect(idsOf(element)).toEqual(['team-me', 'team-2']);
    });

    it('leaves the number of teams to be chosen when the league does not report its size', () => {
      const { element } = renderSetup(leagueWith(), null);

      applyEspn({ settings: importOf(undefined), leagueName: 'Pond', leagueId: '123' });

      expect(numTeams(element)).toBeNull();
    });

    it('leaves the draft as it was until the setup is confirmed', () => {
      const league = leagueWith();
      renderSetup(league);

      setLeague({ scoringType: 'category' });

      expect(league.scoringType).toEqual('points');
    });

    it('asks for the points per stat only in a points league', () => {
      const { element } = mount({ initial: null, seedName: 'My Team', league: leagueWith() });
      expect(element.querySelector('app-stat-weights-editor')).not.toBeNull();

      setLeague({ scoringType: 'category' });

      expect(element.querySelector('app-stat-weights-editor')).toBeNull();
    });
  });

  // Nothing has told a fresh setup where the user drafts, so it starts on no seat at all.
  it('starts on no seat, and will not start the draft until one is chosen', () => {
    const { element, emitted } = renderSetup();

    expect(draftPositionKnown(element)).toBe(false);
    submit(element);
    expect(emitted()).toBeUndefined();
    expect(element.querySelector('#draft-position-error')).not.toBeNull();

    pressYou(element, 3);
    expect(element.querySelector('#draft-position-error')).toBeNull();
    submit(element);
    const mine = emitted()?.draft.teams.find((team) => team.mine);
    expect(emitted()?.draft.order.indexOf(mine!.id)).toBe(2);
  });

  it('keeps Start enabled, and points at the You buttons when pressed without a seat', () => {
    const { element, emitted } = mount({
      initial: null,
      seedName: 'My Team',
      league: leagueWith(),
    });
    chooseTeams(element, 12);
    const list = element.querySelector<HTMLOListElement>('.team-list')!;
    const seats = element.querySelectorAll<HTMLButtonElement>('.team-you');
    const start = element.querySelector<HTMLButtonElement>('.btn-primary')!;

    expect(start.disabled).toBe(false);
    expect(element.querySelector('.field-error')).toBeNull();

    fireEvent.click(start);

    expect(emitted()).toBeUndefined();
    expect(element.querySelector('.field-error')?.textContent).toContain(
      'Press You at your draft position',
    );
    expect(list.getAttribute('aria-describedby')).toBe('draft-position-error');
    expect(document.activeElement).toBe(seats[0]);

    fireEvent.click(seats[3]);

    expect(element.querySelector('.field-error')).toBeNull();
    expect(list.getAttribute('aria-describedby')).toBeNull();
    fireEvent.click(start);
    const mine = emitted()?.draft.teams.find((team) => team.mine);
    expect(emitted()?.draft.order.indexOf(mine!.id)).toBe(3);
  });

  it('keeps the seat a saved setup already carries', () => {
    const { element } = mount({
      initial: {
        teams: [
          { id: 'team-1', name: 'Team 1', mine: false },
          { id: 'team-me', name: 'My Team', mine: true },
        ],
        order: ['team-1', 'team-me'],
        picks: [],
      },
      seedName: 'My Team',
      league: leagueWith(),
    });

    expect(draftPositionKnown(element)).toBe(true);
    expect(myPosition(element)).toEqual(2);
  });

  // Where the league listed the user second, before it had set its order, the second seat is the
  // list's and nobody's choice: the setup asks again, and offers no way back to a board that would
  // be drafted on it.
  it("asks for the seat again on a league's board the league has not ordered", () => {
    const { element, emitted } = mount({
      initial: leagueBoard,
      positionKnown: false,
      seedName: 'My Team',
      league: leagueWith(),
    });

    expect(draftPositionKnown(element)).toBe(false);
    expect(element.querySelector('.setup-hint')?.textContent).toContain(
      "Your league hasn't set its draft order yet.",
    );
    // The league's teams as it listed them, and yours not marked where it happened to list you.
    const rows = rowsOf(element);
    expect(rows.map((row) => row.querySelector<HTMLInputElement>('.team-name')?.value)).toEqual([
      'Bravo',
      'Alpha',
      'Charlie',
    ]);
    expect(element.querySelector('.team-row--mine')).toBeNull();
    expect(element.querySelector('[aria-pressed="true"]')).toBeNull();

    submit(element);
    expect(emitted()).toBeUndefined();

    // Your own team, Alpha, goes to the seat pressed: it stays yours, only its seat was unknown.
    pressYou(element, 3);
    submit(element);
    expect(emitted()?.draft.order).toEqual(['465.l.9.t.2', '465.l.9.t.3', '465.l.9.t.1']);
    expect(emitted()?.draft.teams.map((team) => team.name)).toEqual(['Bravo', 'Charlie', 'Alpha']);
    // The sync switch goes off with the seat: a board set up here is drafted by hand.
    expect(emitted()?.draft.following).toBeUndefined();
  });

  describe('the league and syncing its picks', () => {
    const yahooSync = { leagueName: 'Beer League', leagueKey: '465.l.9', syncedAt: 'then' };
    const espnSync = { leagueName: 'Pond League', leagueId: '123', syncedAt: 'then' };
    const imported: LeagueProjectionSettingsResponse = {
      scoringType: 'category',
      activeScoringColumns: ['goals', 'hits'],
      activeUtilityColumns: [],
      leagueSize: 10,
      rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 2, util: 1, bn: 3, g: 1 },
      unsupportedRosterCodes: [],
      unsupportedStats: [],
    };
    /** The league's draft as it answers: three teams, the user's second, order set or not. */
    const answered = (orderKnown = true): LeagueDraftResponse => ({
      status: 'PRE_DRAFT',
      auction: false,
      orderKnown,
      teams: leagueBoard.teams,
      picks: [],
    });

    const renderSync = (props: Partial<DraftSetupProps> = {}) =>
      mount({
        initial: null,
        seedName: 'My Team',
        league: leagueWith(),
        syncAvailable: true,
        following: false,
        syncCheck: { state: 'idle' },
        draftName: null,
        ...props,
      });

    /** Whether the switch is drawn on, as the settings hand it its `on`. */
    const syncOn = () => mocks.toggle.current?.on ?? false;
    const syncOffered = (element: HTMLElement) =>
      element.querySelector('.sync-row:not(.sync-row--unavailable)') !== null;

    it('is headed Draft Settings, with everything set by hand until a league is imported', () => {
      const { element } = renderSync();

      expect(element.querySelector('h2')?.textContent).toContain('Draft Settings');
      // No league linked: no switch, and nothing held to one.
      expect(element.querySelector('.sync-row')).toBeNull();
      expect(locked(element)).toBe(false);
      expect(element.querySelector('.locked-note')).toBeNull();
      expect(teamsSelect(element).disabled).toBe(false);
      expect(numTeams(element)).toBeNull();
    });

    it('takes the scoring of an imported Yahoo league, switches syncing on and asks about its draft', () => {
      const { element, asked } = renderSync();

      applyYahoo({ settings: imported, leagueName: 'Beer League', leagueKey: '465.l.9' });

      expect(scoring().scoringType).toBe('category');
      expect(syncOn()).toBe(true);
      expect(element.querySelector('.sync-row')?.classList).toContain('sync-row--on');
      expect(asked).toEqual([{ platform: 'Yahoo', id: '465.l.9', name: 'Beer League' }]);
      // The switch's name says what it does, so it carries no tip.
      expect(element.querySelector('.sync-title')?.textContent?.trim()).toBe(
        'Autosync draft picks',
      );
      expect(element.querySelector('.sync-row app-help-tip')).toBeNull();
      // Nothing is locked on a league nobody has heard from.
      expect(locked(element)).toBe(false);
      expect(numTeams(element)).toBe(10);
    });

    it('holds the start while the league is asked', () => {
      const { element, emitted } = renderSync({
        league: leagueWith({ yahooSync }),
        following: true,
        syncCheck: { state: 'checking' },
      });

      submit(element);

      expect(element.querySelector<HTMLButtonElement>('.btn-primary')?.disabled).toBe(true);
      expect(emitted()).toBeUndefined();
      expect(element.querySelector('.sync-status')).not.toBeNull();
    });

    it('locks the teams, the seat and the roster to the league once it has answered', () => {
      const { element, emitted } = renderSync({
        league: leagueWith({ yahooSync }),
        following: true,
        syncCheck: { state: 'ok', league: answered() },
      });

      expect(locked(element)).toBe(true);
      expect(numTeams(element)).toBe(3);
      // The league has set the user's seat (second), so no notice says it will.
      expect(element.querySelector('app-notice')).toBeNull();
      expect(element.querySelector('.locked-note strong')?.textContent?.trim()).toBe('Beer League');
      expect(element.querySelector('.locked-note')?.textContent).toBe(
        'Autosync is active. Team and roster settings from Beer League will be applied.',
      );
      const teams = teamsSelect(element);
      expect(teams.disabled).toBe(true);
      expect(teams.textContent).toContain('3');
      expect(mocks.roster.current?.disabled).toBe(true);
      // The league's teams in its order, to read and not to change.
      const rows = rowsOf(element);
      expect(rows.map((row) => row.querySelector('.team-name')?.textContent?.trim())).toEqual([
        'Bravo',
        'Alpha',
        'Charlie',
      ]);
      expect(rows[1].querySelector('.team-badge--mine')).not.toBeNull();
      expect(element.querySelector('.drag-handle')).toBeNull();
      expect(element.querySelector('input.team-name')).toBeNull();
      expect(element.querySelector('.team-you')).toBeNull();

      // No seat to choose: the league's is the seat.
      submit(element);
      expect(emitted()?.follow).toBe(true);
      expect(emitted()?.league.leagueSize).toBe(3);
    });

    it('shows no seat for a league that has not set its draft order', () => {
      const { element } = renderSync({
        league: leagueWith({ yahooSync }),
        following: true,
        syncCheck: { state: 'ok', league: answered(false) },
      });

      expect(element.querySelector('app-notice')?.textContent).toContain(
        'Your draft position will be available when the draft starts',
      );
      // The league's list is not its order yet, so it is not drawn as one.
      expect(element.querySelector('.team-list')).toBeNull();
    });

    it('hands the three back to the user when syncing is switched off, and asks again when on', () => {
      const { element, emitted, asked } = renderSync({
        initial: leagueBoard,
        positionKnown: false,
        league: leagueWith({ yahooSync }),
        following: true,
        syncCheck: { state: 'ok', league: answered(false) },
      });

      toggleSync();

      expect(syncOn()).toBe(false);
      expect(locked(element)).toBe(false);
      // The seat the league listed is nobody's choice, so it is asked for.
      submit(element);
      expect(emitted()).toBeUndefined();
      pressYou(element, 1);
      submit(element);
      expect(emitted()?.follow).toBe(false);

      toggleSync();
      expect(asked).toEqual([{ platform: 'Yahoo', id: '465.l.9', name: 'Beer League' }]);
    });

    it('says why a league cannot be synced, shows the switch off and leaves the three by hand', () => {
      const { element, asked } = renderSync({
        league: leagueWith({ yahooSync }),
        following: true,
        syncCheck: { state: 'failed', notice: "Draft Mode can't follow an auction draft." },
      });

      expect(syncOn()).toBe(false);
      expect(locked(element)).toBe(false);
      expect(element.querySelector('.sync-status--warn')?.textContent).toContain(
        "Draft Mode can't follow an auction draft.",
      );

      // Switching it on asks the league once more.
      toggleSync();
      expect(asked.length).toBe(1);
    });

    it('takes the scoring of an ESPN league and leaves the rest by hand, its switch greyed out', () => {
      const { element, emitted, asked } = renderSync();

      applyEspn({ settings: imported, leagueName: 'Pond League', leagueId: '123' });

      expect(scoring().scoringType).toBe('category');
      expect(element.querySelector('.sync-row--unavailable')).not.toBeNull();
      expect(syncOffered(element)).toBe(false);
      expect(syncOn()).toBe(false);
      expect(asked).toEqual([]);
      expect(mocks.toggle.current?.disabled).toBe(true);
      expect(mocks.toggle.current?.on).toBe(false);
      expect(element.querySelector('.sync-title')?.textContent?.trim()).toBe(
        'Autosync draft picks',
      );
      expect(element.querySelector('.sync-unavailable')?.textContent?.trim()).toBe(
        'Not available on ESPN',
      );
      expect(element.textContent).not.toContain("Picks can't be synced");
      expect(element.querySelectorAll('.team-you').length).toBe(10);

      pressYou(element, 4);
      submit(element);
      expect(emitted()?.follow).toBe(false);
      expect(emitted()?.league.espnSync?.leagueId).toBe('123');
    });

    it('greys the switch out for an ESPN league even on a board saved following it', () => {
      // A board saved while ESPN drafts were followed still says so; nothing follows it now.
      const { element, asked } = renderSync({
        league: leagueWith({ espnSync }),
        following: true,
        syncCheck: { state: 'ok', league: answered() },
      });

      expect(syncOffered(element)).toBe(false);
      expect(syncOn()).toBe(false);
      expect(locked(element)).toBe(false);
      expect(mocks.toggle.current?.disabled).toBe(true);
      expect(element.querySelector('.sync-unavailable')?.textContent?.trim()).toBe(
        'Not available on ESPN',
      );

      // Angular's calls `toggleSync()` regardless; the greyed switch has nothing to call.
      expect(mocks.toggle.current?.onToggled).toBeUndefined();
      toggleSync();
      expect(asked).toEqual([]);
    });

    it('shows neither switch nor note for a Yahoo league whose draft is not followed here', () => {
      // A finished draft, or Yahoo following switched off: nothing to sync, so nothing is said.
      const { element } = renderSync({ league: leagueWith({ yahooSync }), syncAvailable: false });

      expect(syncOffered(element)).toBe(false);
      expect(element.querySelector('.sync-row')).toBeNull();
      expect(element.textContent).not.toContain("Picks can't be synced");
    });

    it('names a draft not saved yet after the imported league, unless a name was typed', () => {
      const named = renderSync({ draftName: 'AI Projection (7)' }).element;
      applyYahoo({ settings: imported, leagueName: 'Beer League', leagueKey: '465.l.9' });
      expect(named.querySelector<HTMLInputElement>('#draft-name')?.value).toBe('Beer League');

      const typed = renderSync({ draftName: 'AI Projection (7)' }).element;
      typeIn(typed.querySelector<HTMLInputElement>('#draft-name')!, 'Mock #3');
      applyYahoo({ settings: imported, leagueName: 'Beer League', leagueKey: '465.l.9' });
      expect(typed.querySelector<HTMLInputElement>('#draft-name')?.value).toBe('Mock #3');
    });

    it('draws the import in the settings, open on Yahoo when a connect has just come back', () => {
      const { element } = renderSync({ openImport: true });

      expect(mocks.leagueSync.current?.openOnYahoo).toBe(true);
      expect(element.textContent).not.toContain('Import league');
      renderSync();
      expect(mocks.leagueSync.current?.openOnYahoo).toBe(false);
    });
  });

  // The page decides what Cancel means (back to the board, or off the page), so it is always there.
  it('offers Cancel on a new setup too', () => {
    const { element, cancelled } = mount({
      initial: null,
      seedName: 'My Team',
      league: leagueWith(),
    });

    const cancel = [...element.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Cancel',
    );
    fireEvent.click(cancel!);

    expect(cancelled()).toBe(true);
  });

  describe('the name of a draft not saved yet', () => {
    const renderNamed = (draftName: string | null) =>
      mount({ initial: null, seedName: 'My Team', league: leagueWith(), draftName });

    const type = (element: HTMLElement, value: string) =>
      typeIn(element.querySelector<HTMLInputElement>('#draft-name')!, value);

    it('asks no name for a saved draft, which is renamed from its heading', () => {
      const { element, emitted } = renderNamed(null);
      // Angular's presses a seat with no teams drawn, so its setup never confirms; this one does.
      chooseTeams(element, 12);
      pressYou(element, 1);

      submit(element);

      expect(element.querySelector('#draft-name')).toBeNull();
      expect(emitted()).toBeDefined();
      expect(emitted()?.name).toBeUndefined();
    });

    it('sends the name typed', () => {
      const { element, emitted } = renderNamed('AI Projection');
      chooseTeams(element, 12);
      pressYou(element, 1);

      type(element, '  Mock #3 ');
      submit(element);

      expect(emitted()?.name).toEqual('Mock #3');
    });

    // As an unnamed team keeps "Team N": a blank name is not one to create a draft under.
    it('keeps the proposed name when the field is cleared', () => {
      const { element, emitted } = renderNamed('AI Projection');
      chooseTeams(element, 12);
      pressYou(element, 1);

      type(element, '   ');
      submit(element);

      expect(emitted()?.name).toEqual('AI Projection');
    });

    // The page numbers its proposal once the user's drafts are read, which can be after the setup
    // opened: it fills the field until the user types, and never over what they typed.
    it('takes a later proposal until the user types, and not after', () => {
      const { element, rerender } = renderNamed('AI Projection');
      const field = () => element.querySelector<HTMLInputElement>('#draft-name')!;
      expect(field().value).toEqual('AI Projection');

      rerender({ draftName: 'AI Projection (2)' });
      expect(field().value).toEqual('AI Projection (2)');

      type(element, 'Mock #3');
      rerender({ draftName: 'AI Projection (3)' });
      expect(field().value).toEqual('Mock #3');
    });
  });

  describe('keeping the draft in sync with its league', () => {
    const yahooSync = { leagueName: 'HHL', leagueKey: '465.l.9', syncedAt: 'then' };
    const hhl: FollowedLeague = { platform: 'Yahoo', id: '465.l.9', name: 'HHL' };
    /** A finished board that is the league's draft: the user's team seated second of three. */
    const finishedBoard: DraftState = {
      ...leagueBoard,
      picks: [{ playerId: 1, teamId: '465.l.9.t.2' }],
      following: undefined,
      finishedAt: '2026-09-20T00:00:00Z',
    };

    const renderBoard = (props: Partial<DraftSetupProps> = {}) =>
      mount({
        initial: finishedBoard,
        seedName: 'My Team',
        league: leagueWith({ leagueSize: 3, yahooSync }),
        boardSyncedFrom: hhl,
        ...props,
      });

    it('saves at once when nothing the league set has changed', () => {
      const { element, emitted, handle } = renderBoard();

      submit(element);

      expect(handle.current?.syncWarning()).toBeNull();
      expect(emitted()?.league.yahooSync).toEqual(yahooSync);
    });

    it('holds the teams and the roster to the league until it is disconnected', () => {
      const { element } = renderBoard({ boardSyncedFrom: null });

      expect(element.querySelector('.locked-note strong')?.textContent).toEqual('HHL');
      expect(teamsSelect(element).disabled).toBe(true);
      expect(element.textContent).toContain(
        'The number of teams and the roster slots come from HHL.',
      );

      disconnect();

      expect(element.querySelector('.locked-note')).toBeNull();
      expect(teamsSelect(element).disabled).toBe(false);
    });

    it('saves a disconnected league as it was imported, unlinked and not followed', () => {
      const { element, emitted, handle } = renderBoard();
      const weights = mocks.weights.current?.statWeights;

      disconnect();
      submit(element);

      expect(handle.current?.syncWarning()).toBeNull();
      expect(emitted()?.league.yahooSync).toBeUndefined();
      expect(emitted()?.league.statWeights).toEqual(weights);
      expect(emitted()?.follow).toBe(false);
    });

    it("warns before moving the user's seat on the league's board, and keeps the link", () => {
      const { element, emitted, handle } = renderBoard();

      pressYou(element, 1);
      submit(element);

      expect(handle.current?.syncWarning()).toEqual(hhl);
      expect(emitted()).toBeUndefined();
      fireEvent.click(
        element.querySelector<HTMLButtonElement>('[role="alertdialog"] .btn-primary')!,
      );
      expect(emitted()?.draft.order[0]).toEqual('465.l.9.t.1');
      // The scoring is still the league's: only the board stops naming it.
      expect(emitted()?.league.yahooSync).toEqual(yahooSync);
    });

    it('lets a board that is not the league draft be reseated without a word', () => {
      const { element, emitted, handle } = renderBoard({ boardSyncedFrom: null });

      pressYou(element, 1);
      submit(element);

      expect(handle.current?.syncWarning()).toBeNull();
      expect(emitted()?.draft.order[0]).toEqual('465.l.9.t.1');
    });

    it('takes a fresh import as the league, not as a change to it', () => {
      const { element, emitted, handle } = renderBoard();

      applyYahoo({ settings: importOf(3), leagueName: 'HHL', leagueKey: '465.l.9' });
      submit(element);

      expect(handle.current?.syncWarning()).toBeNull();
      expect(emitted()?.league.yahooSync?.leagueKey).toEqual('465.l.9');
    });

    it('says nothing for settings with no league behind them', () => {
      const { element, emitted, handle } = renderBoard({
        league: leagueWith({ leagueSize: 3 }),
        boardSyncedFrom: null,
      });

      setStatWeights(9);
      submit(element);

      expect(handle.current?.syncWarning()).toBeNull();
      expect(emitted()?.league.statWeights['goals']).toEqual(9);
    });

    // React's own: what Angular's page reads off `setupComponent()`, given to `ref` here.
    it('tells the page whether the warning is open, closes it when asked, and saves nothing', () => {
      const { element, emitted, handle } = renderBoard();
      pressYou(element, 1);
      submit(element);
      expect(element.querySelector('[role="alertdialog"]')?.textContent).toContain(
        'Changing the draft order will disconnect this draft from HHL.',
      );

      act(() => handle.current?.cancelSyncBreak());

      expect(handle.current?.syncWarning()).toBeNull();
      expect(element.querySelector('[role="alertdialog"]')).toBeNull();
      expect(emitted()).toBeUndefined();

      // Its own Cancel goes back to the settings in the same way.
      submit(element);
      fireEvent.click(
        element.querySelector<HTMLButtonElement>('[role="alertdialog"] .btn-secondary')!,
      );
      expect(handle.current?.syncWarning()).toBeNull();
      expect(emitted()).toBeUndefined();
    });
  });
});
