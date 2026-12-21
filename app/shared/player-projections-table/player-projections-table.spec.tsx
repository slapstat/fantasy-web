import { QueryClientProvider } from '@tanstack/react-query';
import { act, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import {
  DEFAULT_DECIMAL_SETTINGS,
  type DecimalStatKey,
  type ScaleConfig,
} from '../../../src/app/draft-projection/projection-settings-section/model';
import {
  type ManualRanking,
  PROJECTED_RANKING,
  withMode,
  withOrder,
} from '../../../src/app/models/manual-ranking';
import type { Goalie, Player, Skater } from '../../../src/app/models/player.model';
import type {
  GoalieProjection,
  Projection,
  ScoringType,
  SkaterProjection,
} from '../../../src/app/models/projection.model';
import type {
  ScoringStatKey,
  StatKey,
  UtilityStatKey,
} from '../../../src/app/models/stat-key.model';
import { STAT_LABELS } from '../../../src/app/pipes/stat-names';
import { environment } from '../../../src/environments/environment';
import { createQueryClient } from '../../http/query-client';
import { loadPopovers } from '../popover/popover';
import { loadTooltips } from '../tooltip/tooltip';
import type { PlayerRowProps } from './player-row/player-row';
import {
  PlayerProjectionsTable,
  type PlayerProjectionsTableHandle,
  type PlayerProjectionsTableProps,
} from './player-projections-table';

// Angular's player-projections-table.spec.ts, describe for describe and case for case. Angular's
// reaches into the component (`onStatInput`, `undo`, signals set by hand); React's table has no
// instance, so each case drives the same scenario through the drawn table — a stat typed into its
// cell, a heading pressed, a filter picked, Undo pressed, Ctrl+Z on the document — and reads what
// the rows show, or what the table hands its page (`onPlayerProjectionsChange` after every edit,
// and the `on…Change` of each two-way value). Where Angular reads a score the row draws rounded,
// the row is wrapped to record its props and still draw the real one. Where a case cannot be
// expressed that way, a comment beside it says how it is proved instead.
//
// Angular's `getComponent` also passes `playerProjections`, which is a signal of the component
// rather than an input, so ng-mocks binds nothing to it: its table opens on each player's own line,
// as this one does with no `initialProjections`.

const mocks = vi.hoisted(() => ({
  rookies: vi.fn(),
  injuries: vi.fn(),
  /** The props each row was last drawn with, by player id. */
  rows: new Map<number, unknown>(),
  /** Called with the props of every row drawn, each time one is. */
  drawn: vi.fn(),
}));

// Angular's mocked `PlayerService.getRookieIds` / `getInjuries`, answered per case.
vi.mock('../../projections/projection-model-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-model-api')>()),
  getRookieIds: () => mocks.rookies() as Promise<Set<number> | null>,
  getInjuries: () => mocks.injuries() as Promise<null>,
}));

// The real row, its props recorded: the summary cell prints a score to two places, and the cases
// that hold a score to the exact number read it here.
vi.mock('./player-row/player-row', async (original) => {
  const real = await original<typeof import('./player-row/player-row')>();
  const { memo } = await import('react');
  const RecordedRow = memo(function RecordedRow(props: PlayerRowProps) {
    mocks.rows.set(props.projection.playerId, props);
    mocks.drawn(props);
    return <real.PlayerRow {...props} />;
  });
  return { ...real, PlayerRow: RecordedRow };
});

// An icon is drawn as its name, so a heading's sort arrow can be read.
vi.mock('../icon/icon', () => ({
  Icon: ({ name }: { name: string }) => <app-icon data-name={name} />,
}));

/** The props a row was last drawn with. */
const rowProps = (playerId: number): PlayerRowProps => {
  const props = mocks.rows.get(playerId);
  if (!props) {
    throw new Error(`No row was drawn for player ${playerId}`);
  }
  return props as PlayerRowProps;
};

/** Every pending answer and the renders after it, as Angular's `whenStable` waits for them. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 4; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

/** The argument of a callback's latest call. */
function lastArg<A>(fn: Mock<(arg: A) => void>): A {
  const call = fn.mock.calls.at(-1);
  if (!call) {
    throw new Error('The callback was never called');
  }
  return call[0];
}

describe('PlayerProjectionsTableComponent', () => {
  const mockPlayers: Player[] = [
    {
      id: 1,
      type: 'skater',
      name: 'Connor McDavid',
      teamAbbrev: 'EDM',
      positions: new Set(['C']),
      stats: {
        utility: { gp: 82, toiPerGame: 1320 },
        scoring: {
          stpg: 0,
          stpa: 0,
          stp: 0,
          hatTricks: 0,
          defPoints: 0,
          shifts: 0,
          toi: 0,
          goals: 64,
          assists: 89,
          points: 153,
          plusMinus: 33,
          pim: 36,
          ppg: 22,
          ppa: 38,
          ppp: 60,
          shg: 1,
          sha: 0,
          shp: 1,
          gwg: 8,
          sog: 348,
          shPct: 18.4,
          fw: 812,
          fl: 623,
          hits: 42,
          blocks: 28,
        },
      },
    },
    {
      id: 2,
      type: 'skater',
      name: 'Leon Draisaitl',
      teamAbbrev: 'COL',
      positions: new Set(['C', 'LW']),
      stats: {
        utility: { gp: 80, toiPerGame: 1260 },
        scoring: {
          stpg: 0,
          stpa: 0,
          stp: 0,
          hatTricks: 0,
          defPoints: 0,
          shifts: 0,
          toi: 0,
          goals: 52,
          assists: 76,
          points: 128,
          plusMinus: 18,
          pim: 58,
          ppg: 21,
          ppa: 34,
          ppp: 55,
          shg: 1,
          sha: 2,
          shp: 3,
          gwg: 6,
          sog: 298,
          shPct: 17.4,
          fw: 367,
          fl: 298,
          hits: 51,
          blocks: 19,
        },
      },
    },
    {
      id: 3,
      type: 'goalie',
      name: 'Connor Hellebuyck',
      teamAbbrev: 'WPG',
      stats: {
        utility: { gp: 64 },
        scoring: {
          otl: 0,
          winPct: 0,
          toi: 0,
          gs: 64,
          w: 37,
          l: 22,
          sho: 5,
          sa: 1890,
          sv: 1740,
          ga: 150,
          gaa: 2.39,
          svPct: 0.921,
        },
      },
    },
  ];

  const mockPlayerProjections: Projection[] = [
    {
      type: 'skater',
      playerId: 1,
      stats: {
        scoring: (mockPlayers[0] as Skater).stats.scoring,
        utility: (mockPlayers[0] as Skater).stats.utility,
      },
    },
    {
      type: 'skater',
      playerId: 2,
      stats: {
        scoring: (mockPlayers[1] as Skater).stats.scoring,
        utility: (mockPlayers[1] as Skater).stats.utility,
      },
    },
    {
      type: 'goalie',
      playerId: 3,
      stats: {
        scoring: (mockPlayers[2] as Goalie).stats.scoring,
        utility: (mockPlayers[2] as Goalie).stats.utility,
      },
    },
  ];

  const mockStatWeights: Record<ScoringStatKey, number> = {
    stpg: 0,
    stpa: 0,
    stp: 0,
    hatTricks: 0,
    defPoints: 0,
    shifts: 0,
    toi: 0,
    otl: 0,
    winPct: 0,
    goals: 4.5,
    assists: 3,
    points: 0,
    sog: 0.5,
    hits: 0.33,
    blocks: 0.5,
    gwg: 0.5,
    pim: 0.5,
    ppg: 0.5,
    ppa: 0.5,
    ppp: 0,
    shg: 0.5,
    sha: 0.5,
    shp: 0,
    shPct: 0.5,
    fw: 0.5,
    fl: 0.5,
    plusMinus: 0.5,
    gs: 0,
    w: 4,
    l: 0,
    sho: 3,
    sa: 0,
    sv: 0.2,
    ga: -1,
    gaa: 0,
    svPct: 0,
  };

  const mockScaleSettings = {
    gp: { scale: true, scalableStats: new Set(['goals', 'assists']) },
    toiPerGame: { scale: true, scalableStats: new Set(['goals', 'assists']) },
  } as Record<UtilityStatKey, ScaleConfig>;

  beforeAll(async () => {
    await loadPopovers();
    await loadTooltips();
  });

  beforeEach(() => {
    mocks.rows.clear();
    mocks.drawn.mockReset();
    mocks.rookies.mockReset();
    mocks.rookies.mockResolvedValue(null);
    mocks.injuries.mockReset();
    mocks.injuries.mockResolvedValue(null);
  });

  /** The callbacks the table hands its two-way values and its edits back through. */
  const spiesFor = () => ({
    onPlayerProjectionsChange: vi.fn<(projections: Projection[]) => void>(),
    onScoringTypeChange: vi.fn<(scoringType: ScoringType) => void>(),
    onStatWeightsChange: vi.fn<(statWeights: Record<ScoringStatKey, number>) => void>(),
    onManualRankingChange: vi.fn<(manualRanking: ManualRanking) => void>(),
    onActiveScoringColumnsChange: vi.fn<(columns: Set<ScoringStatKey>) => void>(),
    onActiveUtilityColumnsChange: vi.fn<(columns: Set<UtilityStatKey>) => void>(),
    onDecimalSettingsChange: vi.fn<(settings: Record<DecimalStatKey, number>) => void>(),
    onUseDefaultDecimalsChange: vi.fn<(useDefaults: boolean) => void>(),
  });

  /**
   * Angular's `getComponent`: the table as the editor draws it, with the overrides given, once
   * the reads it starts on arrival (the rookies, the injuries) have answered.
   */
  const getComponent = async (overrides: Partial<PlayerProjectionsTableProps> = {}) => {
    const spies = spiesFor();
    const handle = createRef<PlayerProjectionsTableHandle>();
    const client = createQueryClient();
    let props: PlayerProjectionsTableProps = {
      players: mockPlayers,
      scoringType: 'category',
      statWeights: mockStatWeights,
      activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
      activeUtilityColumns: new Set<UtilityStatKey>(['gp']),
      scaleSettings: mockScaleSettings,
      useDefaultDecimals: true,
      handle,
      ...spies,
      ...overrides,
    };
    const tree = (given: PlayerProjectionsTableProps) => (
      <QueryClientProvider client={client}>
        <PlayerProjectionsTable {...given} />
      </QueryClientProvider>
    );
    const view = render(tree(props));
    await settle();
    return {
      ...view,
      spies,
      handle,
      client,
      /** Angular's `fixture.componentRef.setInput`: the page hands the table new values. */
      setInputs: async (more: Partial<PlayerProjectionsTableProps>) => {
        props = { ...props, ...more };
        view.rerender(tree(props));
        await settle();
      },
      /** Angular's `component.playerProjections()`: what the table last handed its page. */
      projections: () => lastArg(spies.onPlayerProjectionsChange),
      /** Angular's `component.activeScoringColumns()`, as the page last heard of it. */
      scoringColumns: () =>
        spies.onActiveScoringColumnsChange.mock.calls.length
          ? [...lastArg(spies.onActiveScoringColumnsChange)]
          : [...(props.activeScoringColumns ?? [])],
      utilityColumns: () =>
        spies.onActiveUtilityColumnsChange.mock.calls.length
          ? [...lastArg(spies.onActiveUtilityColumnsChange)]
          : [...(props.activeUtilityColumns ?? [])],
    };
  };

  const skaterOf = (projections: Projection[], playerId: number) =>
    projections.find((p) => p.playerId === playerId) as SkaterProjection;
  const goalieOf = (projections: Projection[], playerId: number) =>
    projections.find((p) => p.playerId === playerId) as GoalieProjection;

  /** The body rows, in the order drawn. */
  const bodyRows = () => [
    ...document.querySelectorAll<HTMLTableRowElement>('tbody tr[app-player-row]'),
  ];
  const nameOf = (row: Element) => row.querySelector('.player-name-full')?.textContent ?? '';
  /** Angular's `visibleProjections().map((sp) => sp.projection.playerId)`, read off the rows. */
  const shownIds = (pool: readonly Player[] = mockPlayers) =>
    bodyRows().map((row) => pool.find((player) => player.name === nameOf(row))?.id);
  const rowOf = (name: string) => {
    const row = bodyRows().find((each) => nameOf(each) === name);
    if (!row) {
      throw new Error(`No row for ${name}`);
    }
    return row;
  };

  /** Every heading's text, both header rows: Angular's `findAll('thead th')`. */
  const headings = () =>
    [...document.querySelectorAll('thead th')].map((th) => th.textContent.trim());
  /** The labels of the scoring columns drawn: Angular's `filteredActiveColumns().scoring`. */
  const scoringHeadings = () =>
    [...document.querySelectorAll('thead tr:first-child th.col-stat:not(.col-utility)')].map((th) =>
      th.textContent.trim(),
    );

  /** The field a row holds for a stat, found by its column's heading. */
  const cellInput = (name: string, key: StatKey) => {
    const columns = [...document.querySelectorAll('thead tr:first-child th')];
    const index = columns.findIndex(
      (th) => th.querySelector('.th-sort')?.textContent.trim() === STAT_LABELS[key],
    );
    const input = rowOf(name).children[index]?.querySelector('input');
    if (!input) {
      throw new Error(`No ${key} field for ${name}`);
    }
    return input;
  };

  /** Angular's `onStatInput(playerId, key, { target: { value } })`: the cell typed into. */
  const typeStat = (name: string, key: StatKey, raw: string) =>
    fireEvent.input(cellInput(name, key), { target: { value: raw } });

  /** The sorted heading and its arrow: Angular's `sortColumn()` and `sortDirection()`. */
  const directionOfArrow: Record<string, 'asc' | 'desc'> = {
    'arrow-up': 'asc',
    'arrow-down': 'desc',
  };
  const sortState = () => {
    const th = document.querySelector('thead tr:first-child th.sorted');
    const arrow = th?.querySelector('.sort-arrow app-icon')?.getAttribute('data-name');
    return {
      column: th?.textContent.trim(),
      direction: (arrow && directionOfArrow[arrow]) ?? null,
    };
  };

  /** Angular's `onSort(column)`: the heading pressed. */
  const sortBy = (label: string) => {
    if (label === 'Player') {
      fireEvent.click(document.querySelector('thead th.col-name')!);
      return;
    }
    const button = [...document.querySelectorAll<HTMLButtonElement>('thead .th-sort')].find(
      (each) => each.textContent.trim() === label,
    );
    if (!button) {
      throw new Error(`No ${label} heading`);
    }
    fireEvent.click(button);
  };

  /** The # column as it is rendered: "3" on its own, or "1 (3)" once narrowed or sorted. */
  const rankCells = (): string[] =>
    [...document.querySelectorAll('tbody .col-rank')].map((cell) => cell.textContent.trim());

  /** Angular's `setPositionFilter(filter)`: the position select changed. */
  const setPositionFilter = (value: string) =>
    fireEvent.change(document.querySelector('#position-filter')!, { target: { value } });
  /** Angular's `teamFilter.set(team)`: the team select changed. */
  const setTeamFilter = (value: string) =>
    fireEvent.change(document.querySelector('#team-filter')!, { target: { value } });
  /** Angular's `searchTerm.set(term)`: the search box typed into. */
  const search = (term: string) =>
    fireEvent.input(document.querySelector('#player-search')!, { target: { value: term } });
  /** Ticks or unticks a player in the search box's list: Angular's `pickedPlayerIds.set`. */
  const togglePick = (name: string) => {
    search(name);
    const option = [...document.querySelectorAll('[role="option"]')].find((each) =>
      each.textContent.includes(name),
    );
    if (!option) {
      throw new Error(`${name} is not offered`);
    }
    fireEvent.click(option);
  };

  const resultCount = () => document.querySelector('.result-count')?.textContent.trim();

  const undoButton = () =>
    document.querySelector<HTMLButtonElement>('button[aria-label="Undo last change"]')!;
  const redoButton = () =>
    document.querySelector<HTMLButtonElement>('button[aria-label="Redo change"]')!;

  /**
   * A key pressed where the document hears it, as Angular's `(document:keydown)` listener does,
   * and whether the table took it (`preventDefault`).
   */
  const shortcut = (init: KeyboardEventInit, target: Element = document.body) => {
    const event = createEvent.keyDown(target, init);
    fireEvent(target, event);
    return event.defaultPrevented;
  };

  /** A toolbar button by its words. */
  const toolbarButton = (label: string) => {
    const button = [
      ...document.querySelectorAll<HTMLButtonElement>('.league-controls button'),
    ].find((each) => each.textContent.trim() === label);
    if (!button) {
      throw new Error(`No ${label} button`);
    }
    return button;
  };

  /** The Stats menu, opened. */
  const openStats = async () => {
    await userEvent.click(toolbarButton('Stats'));
    await waitFor(() => expect(document.querySelector('app-columns-menu')).not.toBeNull());
  };
  /** A stat's row in the open Stats menu. */
  const statOption = (label: string) => {
    const option = [
      ...document.querySelectorAll<HTMLButtonElement>('app-columns-menu [role="checkbox"]'),
    ].find((each) => each.querySelector('.add-key')?.textContent === label);
    if (!option) {
      throw new Error(`No ${label} in the Stats menu`);
    }
    return option;
  };
  /** The stats ticked in the open Stats menu's tab: Angular's `shownScoringColumns()`. */
  const tickedStats = () =>
    [...document.querySelectorAll('app-columns-menu [role="checkbox"][aria-checked="true"]')].map(
      (each) => each.querySelector('.add-key')?.textContent,
    );

  /** A column's own menu, behind its ⋮, opened. */
  const openColumnMenu = async (label: string) => {
    const trigger = document.querySelector<HTMLButtonElement>(
      `.th-menu[aria-label="Column settings for ${label}"]`,
    );
    if (!trigger) {
      throw new Error(`No menu for ${label}`);
    }
    await userEvent.click(trigger);
    await waitFor(() => expect(document.querySelectorAll('.column-menu')).toHaveLength(1));
  };
  const closePopover = async () => {
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  };
  const menuItem = (label: string) => {
    const item = [...document.querySelectorAll<HTMLButtonElement>('.column-menu .menu-item')].find(
      (each) => each.textContent.includes(label),
    );
    if (!item) {
      throw new Error(`No ${label} in the column menu`);
    }
    return item;
  };

  /** What a tooltip says, as its trigger is described by it. */
  const tooltipOf = (trigger: Element | null) => {
    const id = trigger?.getAttribute('aria-describedby');
    return id ? document.getElementById(id)?.textContent : null;
  };

  describe('hand ranking', () => {
    const handRankedSkaters = (order: number[] = []): ManualRanking =>
      withOrder(withMode(PROJECTED_RANKING, 'skater', 'manual'), 'skater', order);

    const originalEnabled = environment.manualRankingEnabled;

    beforeEach(() => {
      environment.manualRankingEnabled = true;
    });

    afterEach(() => {
      environment.manualRankingEnabled = originalEnabled;
    });

    /** The # column's fields: there only while `rankableType()` names a type. */
    const rankFields = () => [...document.querySelectorAll<HTMLInputElement>('tbody .rank-input')];

    /**
     * Angular's `showForRanking('skater')`, as the owner reaches it: the Ranking menu's "Show
     * skaters to rank them". The menu sits in the league toolbar, so these tables draw it.
     */
    const showSkatersForRanking = async () => {
      await userEvent.click(toolbarButton('Ranking'));
      await userEvent.click(
        await screen.findByRole('button', { name: 'Show skaters to rank them' }),
      );
    };

    /** Angular's `setRank(playerId, rank)`: a place typed into the row's # field and committed. */
    const setRank = (name: string, rank: number) => {
      const field = rowOf(name).querySelector<HTMLInputElement>('.rank-input');
      if (!field) {
        throw new Error(`No rank field for ${name}`);
      }
      fireEvent.change(field, { target: { value: `${rank}` } });
    };

    it('does not offer the column as an input while the rows are the whole pool', async () => {
      await getComponent({
        rankingControls: true,
        manualRanking: handRankedSkaters(),
        columnControls: true,
      });

      // The number beside a skater there counts him among the goalies too, so it is not the
      // number anyone would type to move him.
      expect(rankFields()).toHaveLength(0);
    });

    it('offers it once the table is narrowed to the type being ranked', async () => {
      await getComponent({
        rankingControls: true,
        manualRanking: handRankedSkaters(),
        columnControls: true,
      });

      await showSkatersForRanking();

      expect(rankFields()).toHaveLength(2);
      expect(shownIds()).toEqual([1, 2]);
    });

    // Angular calls `showForRanking('skater')` on a projected ranking; the menu only offers that
    // view for a hand-ranked type, so the view it sets up (the skaters alone, in ranking order) is
    // set up here by the position filter.
    it('leaves the column alone while the type is ranked by its projections', async () => {
      await getComponent({ rankingControls: true, columnControls: true });

      setPositionFilter('SKATER');

      expect(shownIds()).toEqual([1, 2]);
      expect(rankFields()).toHaveLength(0);
    });

    it('stays off entirely while the build switch is off', async () => {
      environment.manualRankingEnabled = false;
      await getComponent({
        rankingControls: true,
        manualRanking: handRankedSkaters(),
        columnControls: true,
      });

      // No Ranking menu to reach the view from, so it is set up by the position filter.
      expect(
        [...document.querySelectorAll('.league-controls button')].some(
          (button) => button.textContent.trim() === 'Ranking',
        ),
      ).toEqual(false);
      setPositionFilter('SKATER');

      expect(rankFields()).toHaveLength(0);
    });

    it('moves a player to the place typed beside him, and stores everyone above him', async () => {
      const { spies } = await getComponent({
        rankingControls: true,
        manualRanking: handRankedSkaters(),
        columnControls: true,
      });
      await showSkatersForRanking();

      setRank('Leon Draisaitl', 1);

      expect(lastArg(spies.onManualRankingChange).skater.order).toEqual([2]);
      expect(shownIds()).toEqual([2, 1]);
    });

    /** The point of the seats: the board still weighs the moved player against the goalies. */
    it('gives the moved player the value of the place he was put in', async () => {
      await getComponent({
        rankingControls: true,
        manualRanking: handRankedSkaters(),
        columnControls: true,
      });
      await showSkatersForRanking();
      const topValue = rowProps(shownIds()[0]!).playerScore.zScore;

      setRank('Leon Draisaitl', 1);

      expect(shownIds()[0]).toEqual(2);
      expect(rowProps(shownIds()[0]!).playerScore.zScore).toBe(topValue);
    });

    // Angular calls `setRank` while the table shows the whole pool. React's # column is a field
    // only while `rankableType` names a type, so there is no field to type a place into; the
    // place is handed to the table through the row's own `onRankChanged` instead, which is what
    // the field would call.
    it('ignores a place typed while the table is not showing that type alone', async () => {
      const { spies } = await getComponent({
        rankingControls: true,
        manualRanking: handRankedSkaters(),
        columnControls: true,
      });
      expect(rankFields()).toHaveLength(0);

      act(() => rowProps(2).onRankChanged?.({ playerId: 2, rank: 1 }));

      expect(spies.onManualRankingChange).not.toHaveBeenCalled();
      expect(shownIds()).toEqual([1, 2, 3]);
    });
  });

  /**
   * Tiers group a position's players by where the projected value falls away. The chips and the
   * divider rows are both derived, so what is worth pinning down is when they are allowed to show
   * at all: a divider drawn across a list that is not that position's ranked order would claim a
   * cliff that is not on the screen.
   */
  describe('tiers', () => {
    const originalFlag = environment.tiersEnabled;

    beforeEach(() => {
      environment.tiersEnabled = true;
    });

    afterEach(() => {
      environment.tiersEnabled = originalFlag;
    });

    const chipOf = (name: string) => rowOf(name).querySelector('.tier-chip');
    const dividers = () => [...document.querySelectorAll('tbody .tier-divider-row')];

    it('shows nothing while the feature is off', async () => {
      environment.tiersEnabled = false;
      await getComponent();
      setPositionFilter('C');

      expect(document.querySelectorAll('.tier-chip')).toHaveLength(0);
      expect(dividers()).toHaveLength(0);
    });

    it('labels a chip with the position it belongs to when nothing is filtered', async () => {
      await getComponent();

      const badge = chipOf('Connor McDavid');
      expect(badge?.textContent).toBe('C T1');
      expect(tooltipOf(badge)).toContain('centers');
    });

    it('drops the position from the chip once the list is one position', async () => {
      await getComponent();
      setPositionFilter('C');

      expect(chipOf('Connor McDavid')?.textContent).toBe('T1');
    });

    it('opens the list with a divider for the first tier', async () => {
      await getComponent();
      setPositionFilter('C');

      const divider = rowOf('Connor McDavid').previousElementSibling;
      expect(divider?.classList.contains('tier-divider-row')).toBe(true);
      expect(divider?.textContent.trim()).toBe('Tier 1');
    });

    it('draws no divider while every position is in the list', async () => {
      await getComponent();

      expect(dividers()).toHaveLength(0);
    });

    it('draws no divider once the order is not the ranked one', async () => {
      await getComponent();
      setPositionFilter('C');
      sortBy('Goals');

      expect(dividers()).toHaveLength(0);
    });

    it('draws no divider while a search hides part of the order', async () => {
      await getComponent();
      setPositionFilter('C');
      search('McDavid');

      expect(dividers()).toHaveLength(0);
    });

    it('spans a divider across every column the table shows', async () => {
      await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        activeUtilityColumns: new Set<UtilityStatKey>(['gp']),
      });
      setPositionFilter('C');

      // Rank, name and the summary, plus the one utility and two scoring columns.
      expect(document.querySelector('.tier-divider-cell')?.getAttribute('colspan')).toBe('6');
      expect(document.querySelectorAll('thead tr:first-child th')).toHaveLength(6);
    });
  });

  /**
   * Rookie status is a decoration the server may not be able to supply — it comes from a
   * service production runs with switched off. Null has to read as "no marker", never as
   * "nobody is a rookie".
   */
  describe('rookies', () => {
    /** The read resolves asynchronously, so the answer is only there once it settles. */
    const renderWithRookies = async (rookies: Set<number> | null) => {
      mocks.rookies.mockResolvedValue(rookies);
      const drawn = await getComponent();
      expect(mocks.rookies).toHaveBeenCalled();
      return drawn;
    };

    const isRookie = (name: string) => rowOf(name).querySelector('.rookie-badge') !== null;
    const rookiesOnly = () => document.querySelector<HTMLInputElement>('#rookies-only');

    it('marks the rookies and offers the filter', async () => {
      await renderWithRookies(new Set([1]));

      expect(isRookie('Connor McDavid')).toEqual(true);
      expect(isRookie('Leon Draisaitl')).toEqual(false);
      expect(rookiesOnly()).not.toBeNull();
    });

    it('narrows the table to the rookies when the filter is on', async () => {
      await renderWithRookies(new Set([1]));

      fireEvent.click(rookiesOnly()!);

      expect(shownIds()).toEqual([1]);
    });

    it('keeps the brackets when it is the rookie filter doing the narrowing', async () => {
      await renderWithRookies(new Set([2]));

      fireEvent.click(rookiesOnly()!);

      // Draisaitl alone on screen, second in this category league's ranking: the skaters' replacement
      // player, level at nought with the lone goalie, whom the order breaks him ahead of.
      expect(rankCells()).toEqual(['1 (2)']);
    });

    it('offers no filter when the server could not say who is a rookie', async () => {
      await renderWithRookies(null);

      expect(rookiesOnly()).toBeNull();
      expect(isRookie('Connor McDavid')).toEqual(false);
    });

    // Nobody being a rookie is a real answer, but there is nothing to filter to.
    it('offers no filter when nobody in the pool is a rookie', async () => {
      await renderWithRookies(new Set([999]));

      expect(rookiesOnly()).toBeNull();
    });

    // Angular sets `rookiesOnly` by hand while the answer is unknown. React's checkbox is drawn
    // only while there are rookies to filter to, so the filter is turned on while the answer is
    // known, and the next read then cannot say: the filter still on, the answer unknown.
    it('shows every player while the filter is on but the answer is unknown', async () => {
      const { client } = await renderWithRookies(new Set([1]));
      fireEvent.click(rookiesOnly()!);
      expect(shownIds()).toEqual([1]);

      mocks.rookies.mockResolvedValue(null);
      await act(() => client.refetchQueries({ queryKey: ['players', 'rookies'] }));
      await settle();

      expect(bodyRows()).toHaveLength(mockPlayerProjections.length);
    });
  });

  /**
   * The players a reconciliation added are the page's to know and the table's to find: a
   * filter, offered only while there is someone to find.
   */
  describe('new players', () => {
    // `newPlayersAvailable()` draws nothing of its own (the page's notice carries the checkbox),
    // so each case reads it off what turning the filter on does to the rows.
    it('narrows the table to the added players when the filter is on', async () => {
      const { setInputs } = await getComponent({ newPlayerIds: new Set([2]) });

      await setInputs({ newPlayersOnly: true });

      expect(shownIds()).toEqual([2]);
    });

    it('offers no filter when nothing was added', async () => {
      const { setInputs } = await getComponent();

      await setInputs({ newPlayersOnly: true });

      expect(bodyRows()).toHaveLength(mockPlayerProjections.length);
    });

    // An id the pool cannot draw a row for is nothing to filter to either.
    it('offers no filter when none of the added players are in the pool', async () => {
      const { setInputs } = await getComponent({ newPlayerIds: new Set([999]) });

      await setInputs({ newPlayersOnly: true });

      expect(bodyRows()).toHaveLength(mockPlayerProjections.length);
    });
  });

  describe('onStatInput', () => {
    it('should update a scoring stat with a numeric value', async () => {
      const { projections } = await getComponent();
      typeStat('Connor McDavid', 'goals', '70');
      expect(skaterOf(projections(), 1).stats.scoring.goals).toEqual(70);
    });

    it('should parse a plain number for non-toiPerGame utility stats', async () => {
      const { projections } = await getComponent();
      typeStat('Connor McDavid', 'gp', '42');
      expect(skaterOf(projections(), 1).stats.utility.gp).toEqual(42);
    });

    // Angular types into a column the table does not show; here the column is shown, so there is
    // a cell to type into.
    it('should parse mm:ss format for toiPerGame', async () => {
      const { projections } = await getComponent({
        activeUtilityColumns: new Set<UtilityStatKey>(['toiPerGame']),
      });
      typeStat('Connor McDavid', 'toiPerGame', '25:55');
      expect(skaterOf(projections(), 1).stats.utility.toiPerGame).toEqual(1555);
    });

    it('should not modify other players when updating a stat', async () => {
      const { projections } = await getComponent();
      const before = skaterOf(projections(), 2).stats.scoring.goals;
      typeStat('Connor McDavid', 'goals', '99');
      expect(skaterOf(projections(), 2).stats.scoring.goals).toEqual(before);
    });

    it('should read a typed comma as the decimal point it stands in for', async () => {
      const { projections } = await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists', 'shPct']),
      });
      typeStat('Connor McDavid', 'shPct', '2,5');
      expect(skaterOf(projections(), 1).stats.scoring.shPct).toEqual(2.5);
    });

    it('should clamp shPct to 100', async () => {
      const { projections } = await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists', 'shPct']),
      });
      typeStat('Connor McDavid', 'shPct', '110');
      expect(skaterOf(projections(), 1).stats.scoring.shPct).toEqual(100);
    });

    it('should clamp svPct to 100', async () => {
      const { projections } = await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists', 'svPct']),
      });
      typeStat('Connor Hellebuyck', 'svPct', '110');
      expect(goalieOf(projections(), 3).stats.scoring.svPct).toEqual(100);
    });
  });

  describe('onToiKeydown', () => {
    const withToi = () =>
      getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        activeUtilityColumns: new Set<UtilityStatKey>(['toiPerGame']),
      });

    /** A key pressed in a time-on-ice cell, and whether the table took it (`preventDefault`). */
    const pressInToi = (name: string, key: string) => {
      const field = cellInput(name, 'toiPerGame');
      const event = createEvent.keyDown(field, { key });
      fireEvent(field, event);
      return event.defaultPrevented;
    };

    it('should increment toiPerGame by 1 second on ArrowUp', async () => {
      const { projections } = await withToi();
      const prevented = pressInToi('Connor McDavid', 'ArrowUp');
      expect(skaterOf(projections(), 1).stats.utility.toiPerGame).toEqual(1321);
      expect(prevented).toEqual(true);
    });

    it('should decrement toiPerGame by 1 second on ArrowDown', async () => {
      const { projections } = await withToi();
      const prevented = pressInToi('Connor McDavid', 'ArrowDown');
      expect(skaterOf(projections(), 1).stats.utility.toiPerGame).toEqual(1319);
      expect(prevented).toEqual(true);
    });

    it('should not go below 0 seconds on ArrowDown', async () => {
      const { projections } = await withToi();
      // Set toiPerGame to 0 first
      typeStat('Connor McDavid', 'toiPerGame', '0:00');
      pressInToi('Connor McDavid', 'ArrowDown');
      expect(skaterOf(projections(), 1).stats.utility.toiPerGame).toEqual(0);
    });

    it('should not modify other players on ArrowUp', async () => {
      const { projections } = await withToi();
      const before = skaterOf(projections(), 2).stats.utility.toiPerGame;
      pressInToi('Connor McDavid', 'ArrowUp');
      expect(skaterOf(projections(), 2).stats.utility.toiPerGame).toEqual(before);
    });

    it('should ignore non-arrow keys', async () => {
      const { projections } = await withToi();
      const before = skaterOf(projections(), 1).stats.utility.toiPerGame;
      pressInToi('Connor McDavid', 'Enter');
      expect(skaterOf(projections(), 1).stats.utility.toiPerGame).toEqual(before);
    });
  });

  describe('statWeights updates', () => {
    // Angular updates the `statWeights` model by hand; here the weight is typed under its column,
    // the table's own way of changing it.
    it('should recompute projections when statWeights changes', async () => {
      const { spies } = await getComponent({ scoringType: 'points' });
      const firstId = shownIds()[0]!;
      const initialPoints = rowProps(firstId).playerScore.fantasyPoints;

      fireEvent.input(document.querySelector('input[aria-label="Points per Goals"]')!, {
        target: { value: `${mockStatWeights.goals * 2}` },
      });

      expect(lastArg(spies.onStatWeightsChange).goals).toEqual(mockStatWeights.goals * 2);
      const updatedId = shownIds()[0]!;
      const updatedPoints = rowProps(updatedId).playerScore.fantasyPoints;
      expect(updatedPoints).not.toEqual(initialPoints);
    });
  });

  /**
   * The defaults give a column holding fractions a decimal place. Setting that column to none in
   * its menu has to stick, instead of being handed the decimal place straight back.
   */
  describe('setting decimals in a column menu', () => {
    const fractional: Projection[] = mockPlayerProjections.map((projection) =>
      projection.type === 'skater'
        ? {
            ...projection,
            stats: {
              ...projection.stats,
              scoring: { ...projection.stats.scoring, goals: 49.4 },
            },
          }
        : projection,
    );

    // Angular sets `playerProjections` by hand; here the table opens on those rows, and the
    // decimals are set in the column's own menu, which hands back what Angular's case does: the
    // decimals on screen with this column's changed.
    const withFractions = () =>
      getComponent({ initialProjections: fractional, columnControls: true });

    const setColumnDecimals = async (key: DecimalStatKey, decimals: number) => {
      await openColumnMenu(STAT_LABELS[key]);
      fireEvent.input(document.querySelector(`#menu-decimals-${key}`)!, {
        target: { value: `${decimals}` },
      });
      await closePopover();
    };

    it('keeps a fractional column at zero decimals once it is set there', async () => {
      const { spies } = await withFractions();
      expect(cellInput('Connor McDavid', 'goals').value).toBe('49.4');

      await setColumnDecimals('goals', 0);

      expect(lastArg(spies.onUseDefaultDecimalsChange)).toBe(false);
      expect(lastArg(spies.onDecimalSettingsChange).goals).toBe(0);
      expect(cellInput('Connor McDavid', 'goals').value).toBe('49');
    });

    it('keeps the decimal place the defaults gave the other fractional columns', async () => {
      await withFractions();

      await setColumnDecimals('assists', 2);

      expect(cellInput('Connor McDavid', 'goals').value).toBe('49.4');
      expect(cellInput('Connor McDavid', 'assists').value).toBe('89.00');
    });

    it('goes back to the defaults, fractional decimal place included, on a reset', async () => {
      const { spies } = await withFractions();
      await setColumnDecimals('goals', 0);
      await setColumnDecimals('assists', 3);

      // The reset sits under the Stats menu, folded beneath its Decimals.
      await openStats();
      await userEvent.click(document.querySelector<HTMLButtonElement>('.decimals-toggle')!);
      await userEvent.click(document.querySelector<HTMLButtonElement>('.decimals-reset')!);

      expect(lastArg(spies.onUseDefaultDecimalsChange)).toEqual(true);
      expect(lastArg(spies.onDecimalSettingsChange)).toEqual(DEFAULT_DECIMAL_SETTINGS);
      expect(cellInput('Connor McDavid', 'goals').value).toEqual('49.4');
    });
  });

  describe('loading a saved projection', () => {
    it('drops saved entries whose player is no longer in the roster', async () => {
      const missing: Projection = { ...mockPlayerProjections[0], playerId: 999 };
      const { projections } = await getComponent({
        initialProjections: [mockPlayerProjections[0], missing],
      });

      const ids = projections().map((pp) => pp.playerId);
      expect(ids).toEqual([1]);
    });

    /**
     * A row saved as a skater for a player the pool now lists as a goalie holds none of the
     * goalie stats the row's cells read, and the first one to format its value threw (Sentry
     * FANTASY-WEB-D). The player keeps a row, started from their own line.
     */
    it('restarts a saved row from the pool when the pool has the player as the other type', async () => {
      const savedAsSkater: Projection = { ...mockPlayerProjections[0], playerId: 3 };
      const { projections } = await getComponent({
        initialProjections: [mockPlayerProjections[0], mockPlayerProjections[1], savedAsSkater],
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'w']),
      });

      expect(projections()).toEqual([
        mockPlayerProjections[0],
        mockPlayerProjections[1],
        { type: 'goalie', playerId: 3, stats: (mockPlayers[2] as Goalie).stats },
      ]);
    });

    /**
     * An empty pool means the read model did not arrive, not that the league emptied. Filtering
     * against it would discard every row of a saved projection.
     */
    it('keeps every row when there is no player pool to check against', async () => {
      const { projections } = await getComponent({
        players: [],
        initialProjections: mockPlayerProjections,
      });

      expect(projections()).toEqual(mockPlayerProjections);
    });
  });

  describe('column sorting', () => {
    // Angular sorts by Hits and GAA without showing them; a heading is only pressed where it is
    // drawn, so both columns are shown here.
    const withSortableStats = () =>
      getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists', 'hits', 'gaa']),
      });

    it('defaults to the summary column, descending', async () => {
      await withSortableStats();
      expect(sortState()).toEqual({ column: 'Z-Score', direction: 'desc' });
    });

    it('sorts by an individual stat descending when that column is chosen', async () => {
      await withSortableStats();

      sortBy('Hits');

      expect(sortState()).toEqual({ column: 'Hits', direction: 'desc' });
      // Draisaitl 51 > McDavid 42 > Hellebuyck (goalie, no hits) 0
      expect(shownIds()).toEqual([2, 1, 3]);
    });

    it('toggles direction when the same column is chosen again', async () => {
      await withSortableStats();

      sortBy('Hits');
      sortBy('Hits');

      expect(sortState().direction).toEqual('asc');
      // McDavid 42 then Draisaitl 51, and Hellebuyck last: a goalie has no hits at all, which is
      // not the lowest hit total, so he stays at the bottom rather than heading the ascending sort.
      expect(shownIds()).toEqual([1, 2, 3]);
    });

    it('resets to descending when switching to a different column', async () => {
      await withSortableStats();

      sortBy('Hits');
      sortBy('Hits');
      sortBy('Goals');

      expect(sortState()).toEqual({ column: 'Goals', direction: 'desc' });
    });

    it('opens a lower-is-better stat at its good end instead of its bad one', async () => {
      await withSortableStats();

      sortBy('GAA');

      expect(sortState()).toEqual({ column: 'GAA', direction: 'asc' });
    });

    it('still flips a lower-is-better stat on a second click', async () => {
      await withSortableStats();

      sortBy('GAA');
      sortBy('GAA');

      expect(sortState()).toEqual({ column: 'GAA', direction: 'desc' });
    });

    it('sorts players alphabetically when their column is chosen', async () => {
      await withSortableStats();

      sortBy('Player');

      expect(sortState()).toEqual({ column: 'Player', direction: 'asc' });
    });
  });

  describe('goalie minimum games', () => {
    const lowGpGoalie: Player = {
      id: 4,
      type: 'goalie',
      name: 'Tiny Sample',
      teamAbbrev: 'NYR',
      stats: {
        utility: { gp: 3 },
        scoring: {
          otl: 0,
          winPct: 0,
          toi: 0,
          gs: 3,
          w: 3,
          l: 0,
          sho: 1,
          sa: 90,
          sv: 89,
          ga: 1,
          gaa: 0.5,
          svPct: 0.989,
        },
      },
    };
    const pool = [...mockPlayers, lowGpGoalie];
    const ratingScoringColumns = new Set<ScoringStatKey>(['w', 'gaa', 'svPct']);
    const ratingUtilityColumns = new Set<UtilityStatKey>(['gp']);

    /** Angular's `qualified`: a goalie short of the minimum is marked so in his row. */
    const isQualified = (name: string) => rowOf(name).querySelector('.below-min-games') === null;

    it('ranks a goalie below the minimum games last in the summary sort', async () => {
      await getComponent({
        players: pool,
        activeScoringColumns: ratingScoringColumns,
        activeUtilityColumns: ratingUtilityColumns,
        minGoalieGames: 30,
      });

      const order = shownIds(pool);
      expect(order[order.length - 1]).toEqual(4);
      expect(isQualified('Tiny Sample')).toEqual(false);
      expect(rowProps(4).belowMinGames).toEqual(true);
    });

    it('keeps the goalie qualified when its games meet the threshold', async () => {
      await getComponent({
        players: pool,
        activeScoringColumns: ratingScoringColumns,
        activeUtilityColumns: ratingUtilityColumns,
        minGoalieGames: 2,
      });

      expect(isQualified('Tiny Sample')).toEqual(true);
    });

    it('never disqualifies goalies in a points league', async () => {
      await getComponent({
        players: pool,
        scoringType: 'points',
        minGoalieGames: 30,
      });

      expect(isQualified('Tiny Sample')).toEqual(true);
    });
  });

  describe('Z-Score consistency with displayed values (#91)', () => {
    const makeGoalie = (id: number, name: string, team: string, wins: number): Goalie => ({
      id,
      type: 'goalie',
      name,
      teamAbbrev: team,
      stats: {
        utility: { gp: 60 },
        scoring: {
          otl: 0,
          winPct: 0,
          toi: 0,
          gs: 60,
          w: wins,
          l: 20,
          sho: 3,
          sa: 1700,
          sv: 1550,
          ga: 150,
          gaa: 2.6,
          svPct: 0.91,
        },
      },
    });
    const toProjection = (g: Goalie): Projection => ({
      type: 'goalie',
      playerId: g.id,
      stats: {
        scoring: {
          ...g.stats.scoring,
        },
        utility: { ...g.stats.utility },
      },
    });

    // Angular writes the wins into `playerProjections` by hand, below what a cell would let
    // through (a typed 35.000001 is rounded to the column's places before it is stored). The
    // score is worked out from the rows alone, so each state is a table opened on those rows,
    // and its exact z-score read off the props its row was drawn with.
    it('keeps a goalie zScore stable when a stat changes below the displayed precision', async () => {
      const goalies = [
        makeGoalie(10, 'Top G', 'AAA', 35),
        makeGoalie(11, 'Mid G', 'BBB', 30),
        makeGoalie(12, 'Low G', 'CCC', 25),
      ];
      const zScoreWith = async (wins: number) => {
        const { unmount } = await getComponent({
          players: goalies,
          initialProjections: goalies
            .map(toProjection)
            .map((p) =>
              p.playerId === 10 && p.type === 'goalie'
                ? { ...p, stats: { ...p.stats, scoring: { ...p.stats.scoring, w: wins } } }
                : p,
            ),
          scoringType: 'category',
          activeScoringColumns: new Set<ScoringStatKey>(['w']),
          activeUtilityColumns: new Set<UtilityStatKey>(['gp']),
        });
        const zScore = rowProps(10).playerScore.zScore;
        unmount();
        return zScore;
      };
      const before = await zScoreWith(35);

      // A column of whole numbers shows none, so wins reads 35 either way.
      expect(await zScoreWith(35.000001)).toEqual(before);

      // 35.4 is not below the precision: a column holding a fraction is shown with a decimal
      // place, so this is a change the reader can see and the score follows it.
      const withDecimal = await zScoreWith(35.4);
      expect(withDecimal).not.toEqual(before);

      // And below that place it holds still again — 35.44 and 35.4 are the same displayed number.
      expect(await zScoreWith(35.44)).toEqual(withDecimal);
    });
  });

  describe('search and pagination', () => {
    /**
     * A pool large enough to page through. Angular sets `visibleCount` by hand to a page of one;
     * React's is only ever a page of 250 or more (or the cap), so the paging cases are drawn over
     * a pool that runs past a page. No columns, to keep the rows cheap.
     */
    const largePool = (count: number): Player[] =>
      Array.from({ length: count }, (_, index) => ({
        id: 1000 + index,
        type: 'skater' as const,
        name: `Skater ${index + 1}`,
        teamAbbrev: 'EDM',
        positions: new Set(['C' as const]),
        stats: {
          utility: { gp: 82, toiPerGame: 1000 },
          scoring: { ...(mockPlayers[0] as Skater).stats.scoring, goals: index },
        },
      }));
    const drawLargePool = (count: number) =>
      getComponent({
        players: largePool(count),
        activeScoringColumns: new Set<ScoringStatKey>(),
        activeUtilityColumns: new Set<UtilityStatKey>(),
      });
    const showMoreButton = () =>
      [...document.querySelectorAll<HTMLButtonElement>('.table-footer button')].find(
        (button) => button.textContent.trim() === 'Show more',
      );

    it('should return all projections when the search term is empty', async () => {
      await getComponent();
      expect(bodyRows()).toHaveLength(mockPlayers.length);
    });

    it('should filter projections by player name, case-insensitively', async () => {
      await getComponent();
      search('draisaitl');
      expect(shownIds()).toEqual([2]);
    });

    it('should match a substring across multiple players', async () => {
      await getComponent();
      search('connor');
      expect(resultCount()).toEqual('Showing 2 of 2');
    });

    it('shows only the picked players while any are picked, whatever is typed', async () => {
      // The term is then only a search for the next player to tick, so typing it must not take
      // the ones already chosen off the table.
      await getComponent();
      togglePick('Leon Draisaitl');
      togglePick('Connor McDavid');
      search('connor');
      expect(shownIds().sort((a, b) => a! - b!)).toEqual([1, 2]);
    });

    describe('the columns of a pick', () => {
      const withBothKinds = () =>
        getComponent({
          activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists', 'w', 'sv']),
        });

      it('drops the goalie columns while only skaters are picked', async () => {
        await withBothKinds();
        togglePick('Connor McDavid');
        togglePick('Leon Draisaitl');
        expect(scoringHeadings()).toEqual(['Goals', 'Assists']);
      });

      it('drops the skater columns while only goalies are picked', async () => {
        await withBothKinds();
        togglePick('Connor Hellebuyck');
        expect(scoringHeadings()).toEqual(['Wins', 'SV']);
      });

      it('keeps them all for a pick of both kinds, and once the pick is cleared', async () => {
        await withBothKinds();
        togglePick('Connor McDavid');
        togglePick('Connor Hellebuyck');
        expect(scoringHeadings()).toHaveLength(4);

        togglePick('Connor Hellebuyck');
        togglePick('Connor McDavid');
        expect(scoringHeadings()).toHaveLength(4);
      });

      it('falls back to the ranking when the sorted column leaves with the pick', async () => {
        await withBothKinds();
        sortBy('Wins');
        togglePick('Connor McDavid');
        togglePick('Leon Draisaitl');
        expect(sortState().column).toEqual('Z-Score');
      });
    });

    it('offers every player in the pool to pick', async () => {
      await getComponent();
      // Every name holds an "o", so the list under the box is everyone it can offer.
      search('o');
      expect(document.querySelectorAll('[role="option"]')).toHaveLength(mockPlayers.length);
    });

    it('should report no matches for a search that hits nobody', async () => {
      await getComponent();
      search('nobody');
      expect(resultCount()).toBeUndefined();
      expect(document.querySelector('.table-empty')?.textContent).toEqual(
        'No players match your search.',
      );
      expect(bodyRows()).toHaveLength(0);
    });

    it('should cap the visible projections at the visible count and expose hasMore', async () => {
      await drawLargePool(251);
      expect(bodyRows()).toHaveLength(250);
      expect(showMoreButton()).toBeDefined();
    });

    it('should expose the available teams sorted alphabetically', async () => {
      await getComponent();
      const teams = [...document.querySelectorAll<HTMLOptionElement>('#team-filter option')]
        .map((option) => option.value)
        .filter((value) => value !== 'ALL');
      expect(teams).toEqual(['COL', 'EDM', 'WPG']);
    });

    it('should filter projections by team', async () => {
      await getComponent();
      setTeamFilter('EDM');
      expect(shownIds()).toEqual([1]);
    });

    it('should sort projections alphabetically by player name', async () => {
      await getComponent();
      sortBy('Player');
      expect(sortState().direction).toEqual('asc');
      expect(shownIds()).toEqual([3, 1, 2]);
    });

    it('should grow the visible count by one page on showMore', async () => {
      await drawLargePool(501);
      expect(resultCount()).toEqual('Showing 250 of 501');
      fireEvent.click(showMoreButton()!);
      expect(resultCount()).toEqual('Showing 500 of 501');
    });

    it('should reset the visible count when the search term changes', async () => {
      await drawLargePool(300);
      fireEvent.click(showMoreButton()!);
      expect(bodyRows()).toHaveLength(300);
      // Every name in the pool holds the term, so only the count of rows can change.
      search('skater');
      expect(resultCount()).toEqual('Showing 250 of 300');
    });

    it('should reset the visible count when the position filter changes', async () => {
      await drawLargePool(300);
      fireEvent.click(showMoreButton()!);
      expect(bodyRows()).toHaveLength(300);
      // Every player in the pool is a centre, so only the count of rows can change.
      setPositionFilter('C');
      expect(resultCount()).toEqual('Showing 250 of 300');
    });

    it('should cap the visible projections at maxVisiblePlayers', async () => {
      await getComponent({ maxVisiblePlayers: 2 });
      expect(resultCount()).toEqual('Showing 2 of 3');
      expect(bodyRows()).toHaveLength(2);
    });

    // The rest of the list is behind an account, so offering to page into it would be a lie.
    it('should never report more to show when capped, even with players left over', async () => {
      await getComponent({ maxVisiblePlayers: 2 });
      expect(resultCount()).toEqual('Showing 2 of 3');
      expect(showMoreButton()).toBeUndefined();
    });

    // Angular raises `visibleCount` to 500 by hand first. Under a cap React offers no Show more to
    // raise it with, so what is proved is where a new term leaves it: at the cap, not a full page.
    it('should reset back to the cap, not a full page, when the search term changes', async () => {
      await getComponent({ maxVisiblePlayers: 2 });
      search('connor');
      expect(resultCount()).toEqual('Showing 2 of 2');
      search('o');
      expect(resultCount()).toEqual('Showing 2 of 3');
    });
  });

  /**
   * Under a position filter the # column carries two numbers: where the player sits in the
   * position, and where they sit in the ranking. The second only means that if it is counted off
   * the ranking rather than off whatever the table is sorted by.
   */
  describe('the rank column under a position filter', () => {
    const draw = (overrides: Partial<PlayerProjectionsTableProps> = {}) =>
      getComponent({
        scoringType: 'points',
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists', 'hits']),
        ...overrides,
      });

    it('counts the position, and keeps the ranking in brackets', async () => {
      await draw();

      setPositionFilter('C');

      // McDavid outscores Draisaitl, and the centres are the two of them.
      expect(rankCells()).toEqual(['1 (1)', '2 (2)']);
    });

    it('keeps the brackets on the ranking when another column is sorted', async () => {
      await draw();

      setPositionFilter('C');
      // Draisaitl out-hits McDavid, so this turns the two of them around on screen without
      // touching where either sits in the ranking.
      sortBy('Hits');

      expect(rankCells()).toEqual(['1 (2)', '2 (1)']);
    });

    it('shows one number while the whole pool is on screen', async () => {
      await draw();

      expect(rankCells()).toEqual(['1', '2', '3']);
    });

    it('counts the sorted order over the whole pool, with the ranking in brackets', async () => {
      await draw();
      // Angular's `overallRanks()`: the whole pool in ranking order, which is how the table opens.
      const ranking = new Map(shownIds().map((id, index) => [id, index + 1]));

      sortBy('Hits');

      // Sorted by hits the "1" is the hardest hitter, whoever tops the ranking.
      expect(rankCells()).toEqual(
        shownIds().map((id, index) => `${index + 1} (${ranking.get(id)})`),
      );
      expect(rankCells()[0]).not.toEqual('1 (1)');
    });

    // Any filter narrows the pool the same way, so any of them leaves the same question:
    // first of what is on screen, and where in the ranking?
    it('keeps the brackets when it is the team filter doing the narrowing', async () => {
      await draw();

      // Draisaitl plays for COL here, and sits second in the ranking behind McDavid.
      setTeamFilter('COL');

      expect(rankCells()).toEqual(['1 (2)']);
    });
  });

  describe('a sorted column the position filter takes away', () => {
    const withWins = () =>
      getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists', 'w']),
      });

    it('falls back to the ranking rather than an order nothing explains', async () => {
      await withWins();

      sortBy('Wins');
      setPositionFilter('C');

      expect(sortState()).toEqual({ column: 'Z-Score', direction: 'desc' });
    });

    it('leaves a sorted column the filter still shows', async () => {
      await withWins();

      sortBy('Goals');
      setPositionFilter('C');

      expect(sortState().column).toEqual('Goals');
    });
  });

  describe('template', () => {
    it('should not offer a Show more button when the row count is capped', async () => {
      await getComponent({ maxVisiblePlayers: 2 });
      expect(document.querySelectorAll('.table-footer button')).toHaveLength(0);
    });

    it('should render one row per player in the table body', async () => {
      await getComponent();
      expect(document.querySelectorAll('tbody tr')).toHaveLength(mockPlayers.length);
    });

    it('should render the player name in each body row', async () => {
      await getComponent();
      const tableText = document.querySelector('tbody')?.textContent;
      expect(tableText).toContain('Connor McDavid');
      expect(tableText).toContain('Leon Draisaitl');
    });

    it('should render a column header for each active scoring column', async () => {
      await getComponent();
      expect(headings()).toContain('Goals');
      expect(headings()).toContain('Assists');
    });

    it('should show utility column headers for active utility columns', async () => {
      await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        activeUtilityColumns: new Set<UtilityStatKey>(['gp']),
      });
      expect(headings()).toContain('GP');
    });

    it('should hide utility columns when activeUtilityColumns is empty', async () => {
      await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        activeUtilityColumns: new Set<UtilityStatKey>(),
      });
      expect(headings()).not.toContain('GP');
    });

    it('should show the Total Points column header when scoringType is "points"', async () => {
      await getComponent({ scoringType: 'points' });
      expect(headings().some((h) => h.includes('Total Points'))).toEqual(true);
    });

    it('should hide the Total Points column header when scoringType is "category"', async () => {
      await getComponent({ scoringType: 'category' });
      expect(headings().some((h) => h.includes('Total Points'))).toEqual(false);
    });

    it('should render the weight input row when scoringType is "points"', async () => {
      await getComponent({ scoringType: 'points' });
      expect(document.querySelectorAll('.weight-row')).toHaveLength(1);
    });

    it('should not render the weight input row when scoringType is "category"', async () => {
      await getComponent({ scoringType: 'category' });
      expect(document.querySelectorAll('.weight-row')).toHaveLength(0);
    });

    it('should render the toiPerGame input as type="text" with mm:ss format', async () => {
      await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        activeUtilityColumns: new Set<UtilityStatKey>(['toiPerGame']),
      });
      const toiInput = document.querySelector<HTMLInputElement>('.col-toiPerGame input')!;
      expect(toiInput.type).toEqual('text');
      expect(toiInput.value).toEqual('22:00');
    });

    it('should render a non-toiPerGame utility input as a decimal text field', async () => {
      await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        activeUtilityColumns: new Set<UtilityStatKey>(['gp']),
      });
      // Not a number field: the browser writes one in the machine's locale, and this app writes
      // a decimal point.
      const gpInput = document.querySelector<HTMLInputElement>('.col-gp input')!;
      expect(gpInput.type).toEqual('text');
      expect(gpInput.getAttribute('inputmode')).toEqual('decimal');
    });
  });

  // Angular's page reaches the method through `viewChild`; React's through the table's `handle`.
  describe('applyFullSeasonGames', () => {
    it('sets skaters to 84 games and leaves goalies alone', async () => {
      const { handle, projections } = await getComponent();
      act(() => handle.current!.applyFullSeasonGames(true, 0));
      expect(skaterOf(projections(), 1).stats.utility.gp).toEqual(84);
      expect(skaterOf(projections(), 2).stats.utility.gp).toEqual(84);
      expect(goalieOf(projections(), 3).stats.utility.gp).toEqual(64);
    });

    it('scales goalies proportionally when they are opted in', async () => {
      const { handle, projections } = await getComponent();
      act(() => handle.current!.applyFullSeasonGames(true, 0, true));
      // Goalie gp 64 -> round(64 * 84 / 82) = 66
      expect(goalieOf(projections(), 3).stats.utility.gp).toEqual(66);
    });
  });

  describe('header layout', () => {
    it('keeps the title beside the controls while there is no league toolbar', async () => {
      await getComponent();
      expect(document.querySelectorAll('.table-header--stacked')).toHaveLength(0);
      expect(document.querySelectorAll('.league-controls')).toHaveLength(0);
    });

    it('leaves saying which league to the page, not a dot on League setup', async () => {
      // The toolbar's own action names the league in words; a dot here would be the same fact
      // twice, an inch apart.
      await getComponent({ columnControls: true, syncedLeagueName: 'Puck Luck Dynasty' });

      expect(document.querySelectorAll('.league-setup-btn')).toHaveLength(1);
      expect(document.querySelectorAll('.league-setup-btn .sync-dot')).toHaveLength(0);
    });

    it('does not offer League setup in a points league with nothing behind it', async () => {
      // Its scoring is the weight row in the header; the menu would open on an empty popover.
      await getComponent({ columnControls: true, scoringType: 'points', syncedLeagueName: null });
      expect(document.querySelectorAll('.league-setup-btn')).toHaveLength(0);
    });

    it('offers it in a points league that has a league to re-sync', async () => {
      await getComponent({
        columnControls: true,
        scoringType: 'points',
        syncedLeagueName: 'Puck Luck Dynasty',
      });
      expect(document.querySelectorAll('.league-setup-btn')).toHaveLength(1);
    });

    it('offers it in a category league, which ranks by the settings it holds', async () => {
      await getComponent({ columnControls: true, scoringType: 'category', syncedLeagueName: null });
      expect(document.querySelectorAll('.league-setup-btn')).toHaveLength(1);
    });

    it('keeps picking stats in the toolbar rather than in a scrolled-away column', async () => {
      await getComponent({ columnControls: true });
      expect(document.querySelectorAll('.col-add')).toHaveLength(0);
      const toolbarButtons = [...document.querySelectorAll('.league-controls .btn')].map((button) =>
        button.textContent.trim(),
      );
      // Named for what it decides — which stats the projection scores — not for the column each
      // one happens to occupy.
      expect(toolbarButtons.some((label) => label.includes('Stats'))).toEqual(true);
    });

    it('groups the stat picker with the league settings, not with the filters', async () => {
      // Which stats are active is what the projection is scored on — the same kind of decision as
      // points-or-category and the league setup, not a way of narrowing what is on screen.
      await getComponent({ columnControls: true });

      expect(
        [...document.querySelectorAll('.filter-controls .btn')].some((button) =>
          button.textContent.includes('Stats'),
        ),
      ).toEqual(false);
    });

    it('stacks the title above the toolbar once the league controls are there', async () => {
      // Side by side, the toolbar squeezes the heading onto two lines even on a wide screen.
      await getComponent({ columnControls: true });
      expect(document.querySelectorAll('.table-header--stacked')).toHaveLength(1);
      expect(document.querySelectorAll('.league-controls')).toHaveLength(1);
    });

    it('folds the league settings behind one toggle that a phone can open', async () => {
      // Desktop hides the toggle in CSS; the markup is the same at every width, so what the test
      // can hold is that the toggle and the group it opens are wired to each other.
      await getComponent({ columnControls: true });

      const toggle = document.querySelector<HTMLButtonElement>('.settings-toggle')!;
      expect(toggle.getAttribute('aria-expanded')).toEqual('false');
      expect(document.querySelectorAll('.league-controls--open')).toHaveLength(0);

      fireEvent.click(toggle);
      // Angular's `settingsOpen()`, as the toggle says it.
      expect(toggle.getAttribute('aria-expanded')).toEqual('true');
      expect(document.querySelectorAll('.league-controls--open')).toHaveLength(1);
    });

    it('does not draw the settings toggle where there are no settings to fold', async () => {
      await getComponent({ columnControls: false });
      expect(document.querySelectorAll('.settings-toggle')).toHaveLength(0);
    });

    it('keeps Decimals out of the toolbar: it lives under the stat picker', async () => {
      // Every column already has its decimals in its own menu; the bulk setting was the only
      // control left on a row of its own on a phone.
      await getComponent({ columnControls: true });
      const toolbarText = document.querySelector('.table-controls')?.textContent;
      expect(toolbarText).not.toContain('Decimals');
    });

    it('leaves the filter selects without a visible label', async () => {
      // "All players" and "All teams" already say what each select narrows; the label is kept
      // for screen readers only. Angular reads the picker's `showLabel()`: React's draws no
      // label for the box without it, and names the box for a screen reader instead.
      await getComponent({ columnControls: true });
      expect(document.querySelector('app-player-picker label')).toBeNull();
      expect(document.querySelector('#player-search')?.getAttribute('aria-label')).toEqual(
        'Search player',
      );
    });
  });

  describe('picking columns', () => {
    it('ticks the box before the table has been rescored', async () => {
      // Rescoring the pool and rebuilding every row is a few hundred milliseconds, and the table
      // would spend them before painting the tick. The menu answers the click straight away and
      // the columns follow.
      const drawn = await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        columnControls: true,
      });
      await openStats();

      fireEvent.click(statOption('Goals'));

      expect(tickedStats()).toEqual(['Assists']);
      expect(drawn.scoringColumns()).toEqual(['goals', 'assists']);
      expect(scoringHeadings()).toEqual(['Goals', 'Assists']);

      // Angular's `flushColumnToggles()`: the frame the change waits for.
      await waitFor(() => expect(drawn.scoringColumns()).toEqual(['assists']));
      expect(scoringHeadings()).toEqual(['Assists']);
    });

    it('rescores once for several stats ticked in a row', async () => {
      const drawn = await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals']),
        columnControls: true,
      });
      await openStats();

      fireEvent.click(statOption('Assists'));
      fireEvent.click(statOption('Hits'));
      expect(tickedStats()).toEqual(['Goals', 'Assists', 'Hits']);
      mocks.drawn.mockClear();

      await waitFor(() => expect(drawn.scoringColumns()).toEqual(['goals', 'assists', 'hits']));
      // Angular's one `flushColumnToggles()`: the rows were rebuilt with both stats at once, and
      // never with Assists alone. (The page still hears each tick, as Angular's model emits per
      // `set`; it is the rescoring that happens once.)
      const columnsDrawn = mocks.drawn.mock.calls.map(([props]) =>
        [...(props as PlayerRowProps).activeColumns.scoring].join(),
      );
      expect(columnsDrawn.length).toBeGreaterThan(0);
      expect(new Set(columnsDrawn)).toEqual(new Set(['goals,assists,hits']));
      // Each tick is still its own undo step — batching is about the work, not about the history.
      await userEvent.click(undoButton());
      expect(drawn.scoringColumns()).toEqual(['goals', 'assists']);
    });

    // The tick and the undo land before the column change's frame, so the undo flushes the queued
    // change and takes it back within one render: the real columns end on the object they began
    // as. The menu follows anyway, as Angular's linked signal does, because it counts the writes.
    it('follows a column change made anywhere else, such as an undo', async () => {
      await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        columnControls: true,
      });
      await openStats();

      fireEvent.click(statOption('Goals'));
      shortcut({ key: 'z', ctrlKey: true });

      expect(tickedStats()).toEqual(['Goals', 'Assists']);
    });
  });

  describe('undo/redo', () => {
    const goalsOf = (projections: Projection[], playerId: number) =>
      skaterOf(projections, playerId).stats.scoring.goals;

    it('starts with no history', async () => {
      await getComponent();
      expect(undoButton().disabled).toEqual(true);
      expect(redoButton().disabled).toEqual(true);
    });

    it('undo brings back a column removed from its header menu', async () => {
      const drawn = await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        columnControls: true,
      });

      await openColumnMenu('Goals');
      await userEvent.click(menuItem('Remove column'));
      await waitFor(() => expect(drawn.scoringColumns()).toEqual(['assists']));
      expect(undoButton().disabled).toEqual(false);

      await userEvent.click(undoButton());
      expect(drawn.scoringColumns()).toEqual(['goals', 'assists']);
      expect(redoButton().disabled).toEqual(false);

      await userEvent.click(redoButton());
      expect(drawn.scoringColumns()).toEqual(['assists']);
    });

    it('undo brings back a removed utility column', async () => {
      const drawn = await getComponent({
        activeUtilityColumns: new Set<UtilityStatKey>(['gp']),
        columnControls: true,
      });

      await openColumnMenu('GP');
      await userEvent.click(menuItem('Remove column'));
      await waitFor(() => expect(drawn.utilityColumns()).toEqual([]));

      await userEvent.click(undoButton());
      expect(drawn.utilityColumns()).toEqual(['gp']);
    });

    it('keeps a stat edit and a column removal as separate undo steps', async () => {
      const drawn = await getComponent({
        activeScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
        columnControls: true,
      });
      const original = goalsOf(drawn.projections(), 1);

      typeStat('Connor McDavid', 'goals', '70');
      await openColumnMenu('Assists');
      await userEvent.click(menuItem('Remove column'));

      await userEvent.click(undoButton());
      expect(drawn.scoringColumns()).toEqual(['goals', 'assists']);
      expect(goalsOf(drawn.projections(), 1)).toEqual(70);

      await userEvent.click(undoButton());
      expect(goalsOf(drawn.projections(), 1)).toEqual(original);
    });

    it('undo restores the value the cell had before the edit and enables redo', async () => {
      const { projections } = await getComponent();
      const original = goalsOf(projections(), 1);

      typeStat('Connor McDavid', 'goals', '70');
      expect(goalsOf(projections(), 1)).toEqual(70);
      expect(undoButton().disabled).toEqual(false);

      fireEvent.click(undoButton());
      expect(goalsOf(projections(), 1)).toEqual(original);
      expect(undoButton().disabled).toEqual(true);
      expect(redoButton().disabled).toEqual(false);
    });

    it('coalesces consecutive edits to the same cell into one undo step', async () => {
      const { projections } = await getComponent();
      const original = goalsOf(projections(), 1);

      // Typing "7" then "70" into the same cell without leaving it.
      typeStat('Connor McDavid', 'goals', '7');
      typeStat('Connor McDavid', 'goals', '70');
      expect(goalsOf(projections(), 1)).toEqual(70);

      fireEvent.click(undoButton());
      expect(goalsOf(projections(), 1)).toEqual(original);
      expect(undoButton().disabled).toEqual(true);
    });

    it('keeps edits to different cells as separate undo steps', async () => {
      const { projections } = await getComponent();
      const originalGoals = goalsOf(projections(), 1);

      typeStat('Connor McDavid', 'goals', '70');
      typeStat('Connor McDavid', 'assists', '90');

      fireEvent.click(undoButton());
      expect(goalsOf(projections(), 1)).toEqual(70);
      fireEvent.click(undoButton());
      expect(goalsOf(projections(), 1)).toEqual(originalGoals);
    });

    // Angular calls `onRowFocusOut` with no `relatedTarget`; here the cell's own focus goes in and
    // then out of the row, to nowhere.
    it('starts a new undo step for the same cell after focus leaves the row', async () => {
      const { projections } = await getComponent();
      const original = goalsOf(projections(), 1);

      act(() => cellInput('Connor McDavid', 'goals').focus());
      typeStat('Connor McDavid', 'goals', '70');
      act(() => cellInput('Connor McDavid', 'goals').blur());
      act(() => cellInput('Connor McDavid', 'goals').focus());
      typeStat('Connor McDavid', 'goals', '75');

      fireEvent.click(undoButton());
      expect(goalsOf(projections(), 1)).toEqual(70);
      fireEvent.click(undoButton());
      expect(goalsOf(projections(), 1)).toEqual(original);
    });

    it('redo re-applies an undone edit', async () => {
      const { projections } = await getComponent();

      typeStat('Connor McDavid', 'goals', '70');
      fireEvent.click(undoButton());
      fireEvent.click(redoButton());

      expect(goalsOf(projections(), 1)).toEqual(70);
      expect(redoButton().disabled).toEqual(true);
    });

    it('clears the redo stack when a new edit is made after an undo', async () => {
      await getComponent();

      typeStat('Connor McDavid', 'goals', '70');
      fireEvent.click(undoButton());
      expect(redoButton().disabled).toEqual(false);

      typeStat('Connor McDavid', 'assists', '90');
      expect(redoButton().disabled).toEqual(true);
    });

    it('records a Full season bulk edit as its own undo step', async () => {
      const { handle, projections } = await getComponent();

      typeStat('Connor McDavid', 'goals', '70');
      act(() => handle.current!.applyFullSeasonGames(true, 0));
      expect(skaterOf(projections(), 1).stats.utility.gp).toEqual(84);

      fireEvent.click(undoButton());
      expect(skaterOf(projections(), 1).stats.utility.gp).toEqual(82);
      expect(goalsOf(projections(), 1)).toEqual(70);
    });

    // The buttons are disabled with nothing to undo or redo, so the shortcuts ask instead.
    it('undo and redo are no-ops when their stacks are empty', async () => {
      const { projections } = await getComponent();
      const original = goalsOf(projections(), 1);

      shortcut({ key: 'z', ctrlKey: true });
      shortcut({ key: 'z', ctrlKey: true, shiftKey: true });

      expect(goalsOf(projections(), 1)).toEqual(original);
      expect(undoButton().disabled).toEqual(true);
      expect(redoButton().disabled).toEqual(true);
    });
  });

  // Angular calls the host listener with a made-up event; here the key is pressed where the
  // document hears it.
  describe('onHistoryKeydown', () => {
    const goalsOf = (projections: Projection[]) => skaterOf(projections, 1).stats.scoring.goals;

    it('undoes on Ctrl+Z', async () => {
      const { projections } = await getComponent();
      typeStat('Connor McDavid', 'goals', '70');

      const prevented = shortcut({ key: 'z', ctrlKey: true });

      expect(prevented).toEqual(true);
      expect(goalsOf(projections())).toEqual(64);
    });

    it('redoes on Ctrl+Shift+Z', async () => {
      const { projections } = await getComponent();
      typeStat('Connor McDavid', 'goals', '70');
      fireEvent.click(undoButton());

      shortcut({ key: 'z', ctrlKey: true, shiftKey: true });

      expect(goalsOf(projections())).toEqual(70);
    });

    it('redoes on Ctrl+Y', async () => {
      const { projections } = await getComponent();
      typeStat('Connor McDavid', 'goals', '70');
      fireEvent.click(undoButton());

      shortcut({ key: 'y', ctrlKey: true });

      expect(goalsOf(projections())).toEqual(70);
    });

    it('ignores the shortcut without a ctrl/meta modifier', async () => {
      const { projections } = await getComponent();
      typeStat('Connor McDavid', 'goals', '70');

      shortcut({ key: 'z' });

      expect(goalsOf(projections())).toEqual(70);
    });

    // Angular's made-up event names a rename field the page does not hold; here it is the
    // table's own search box, a text field that is not a stat cell.
    it('leaves native undo alone in a non-stat input field', async () => {
      const { projections } = await getComponent();
      typeStat('Connor McDavid', 'goals', '70');

      const prevented = shortcut(
        { key: 'z', ctrlKey: true },
        document.querySelector('#player-search')!,
      );

      expect(prevented).toEqual(false);
      expect(goalsOf(projections())).toEqual(70);
    });
  });
});
