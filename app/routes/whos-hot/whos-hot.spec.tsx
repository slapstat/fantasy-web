import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SplitSeasonListResponse } from '../../../src/app/api/models/split-season-list-response';
import { DEFAULT_ROSTER_SLOTS } from '../../../src/app/draft-projection/projection-defaults';
import type { Player } from '../../../src/app/models/player.model';
import type { GoalieStats } from '../../../src/app/models/projection.model';
import type { WhosHotSettings } from '../../../src/app/services/whos-hot-settings';
import type { GameSpan, HotPlayer, RosterLeague } from '../../../src/app/services/whos-hot-splits';
import { FREE_PRESET } from '../../../src/app/whos-hot/game-range-selector/game-range';
import { SEASONS } from '../../../src/app/whos-hot/season.model';
import type { EntitlementSnapshot } from '../../account/entitlement-store';
import { entitlements, features } from '../../app-services';
import { NO_FEATURES } from '../../features/features';
import { createQueryClient } from '../../http/query-client';
import { resetReturnForTests } from '../../leagues/connect-return';
import type { LeagueImportButtonProps } from '../../shared/league-import-button/league-import-button';
import type { LeagueSyncProps } from '../../shared/league-sync/league-sync';
import type { LeagueSyncDialogProps } from '../../shared/league-sync/league-sync-dialog';
import { renderAt } from '../../testing/render-at';
import type { GameRangeSelectorProps } from './game-range-selector/game-range-selector';
import type { HotPlayersTableProps } from './hot-players-table/hot-players-table';

// Angular's whos-hot.spec.ts, case for case. Angular's spec mocks the page's children with
// ng-mocks and reads the page's signals; these stand-ins record what the page hands its children,
// and each signal Angular's spec reads is read off the child it is bound to: the range off the
// range bar, the board off the table, the season off the table's season label. Where Angular's
// spec sets a signal or calls a method, this does what the child bound to it would do: the range
// bar's and the table's change callbacks, the import's sync and disconnect, the season dropdown.

const mocks = vi.hoisted(() => ({
  splits: vi.fn<(span: GameSpan) => Promise<HotPlayer[]>>(),
  seasons: vi.fn<() => Promise<SplitSeasonListResponse>>(),
  rosteredPlayerIds: vi.fn<(league: RosterLeague) => Promise<ReadonlySet<number>>>(),
  getPlayers: vi.fn<() => Promise<Player[]>>(),
  load: vi.fn<() => WhosHotSettings | null>(),
  save: vi.fn<(settings: WhosHotSettings) => void>(),
  /** What the page last handed each stand-in; undefined while it is not drawn. */
  range: { current: undefined as GameRangeSelectorProps | undefined },
  table: { current: undefined as (HotPlayersTableProps & { instance: number }) | undefined },
  sync: { current: undefined as LeagueSyncProps | undefined },
  importButton: { current: undefined as LeagueImportButtonProps | undefined },
  /** How many tables have been drawn, so a table drawn afresh has a number of its own. */
  tables: { drawn: 0 },
}));

vi.mock('./whos-hot-api', async (original) => ({
  ...(await original<typeof import('./whos-hot-api')>()),
  // As Angular's spec stubs `WhosHotService`: by what each is asked, not the abort signal.
  splitSeasons: () => mocks.seasons(),
  splits: (span: GameSpan) => mocks.splits(span),
  rosteredPlayerIds: (league: RosterLeague) => mocks.rosteredPlayerIds(league),
}));
vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  getPlayers: () => mocks.getPlayers(),
}));
vi.mock('../../../src/app/services/whos-hot-settings', () => ({
  WhosHotSettingsStorage: class {
    load() {
      return mocks.load();
    }
    save(settings: WhosHotSettings) {
      mocks.save(settings);
    }
  },
}));
vi.mock('./game-range-selector/game-range-selector', () => ({
  GameRangeSelector: (props: GameRangeSelectorProps) => {
    mocks.range.current = props;
    return <app-game-range-selector />;
  },
}));
vi.mock('./hot-players-table/hot-players-table', () => ({
  HotPlayersTable: function HotPlayersTable(props: HotPlayersTableProps) {
    const [instance] = useState(() => ++mocks.tables.drawn);
    mocks.table.current = { ...props, instance };
    return (
      <app-hot-players-table>
        {props.toolbarActions}
        {props.status}
      </app-hot-players-table>
    );
  },
}));
vi.mock('../../shared/league-import-button/league-import-button', () => ({
  LeagueImportButton: (props: LeagueImportButtonProps) => {
    mocks.importButton.current = props;
    return (
      <app-league-import-button>
        <button type="button" onClick={() => props.onPressed?.()}>
          League
        </button>
      </app-league-import-button>
    );
  },
}));
vi.mock('../../shared/league-sync/league-sync-dialog', () => ({
  LeagueSyncDialog: ({ children }: LeagueSyncDialogProps) => (
    <app-league-sync-dialog>{children}</app-league-sync-dialog>
  ),
}));
vi.mock('../../shared/league-sync/league-sync', () => ({
  LeagueSync: (props: LeagueSyncProps) => {
    mocks.sync.current = props;
    return <app-league-sync />;
  },
}));

const { default: WhosHot } = await import('./whos-hot');

/** The league a visit has synced, which the board waits for before it draws anything. */
const LEAGUE = { leagueName: 'HHL', leagueKey: '465.l.9', syncedAt: 't' };

/** Longer than the component's settle delay, so a settled range has had its chance to fetch. */
const AFTER_THE_DRAG_MS = 400;

/** The summer before 2026-27: last season finished at 82 games, the next one has none yet. */
const SUMMER: SplitSeasonListResponse = {
  defaultSeason: 2025,
  seasons: [
    { season: 2026, scheduleGames: 84, gamesPlayed: 0 },
    { season: 2025, scheduleGames: 82, gamesPlayed: 82 },
  ],
};

/** November 2026: the furthest team has played twelve of its 84. */
const NOVEMBER: SplitSeasonListResponse = {
  defaultSeason: 2026,
  seasons: [
    { season: 2026, scheduleGames: 84, gamesPlayed: 12 },
    { season: 2025, scheduleGames: 82, gamesPlayed: 82 },
  ],
};

/** Opening night of 2026-27: the furthest team has played once, and half the league not at all. */
const OPENING_NIGHT: SplitSeasonListResponse = {
  defaultSeason: 2026,
  seasons: [
    { season: 2026, scheduleGames: 84, gamesPlayed: 1 },
    { season: 2025, scheduleGames: 82, gamesPlayed: 82 },
  ],
};

/** The fifth night: the furthest team has five games in. */
const FIFTH_NIGHT: SplitSeasonListResponse = {
  defaultSeason: 2026,
  seasons: [
    { season: 2026, scheduleGames: 84, gamesPlayed: 5 },
    { season: 2025, scheduleGames: 82, gamesPlayed: 82 },
  ],
};

function poolGoalie(id: number, name: string, teamAbbrev: string): Player {
  return { type: 'goalie', id, name, teamAbbrev, stats: {} as GoalieStats };
}

/** A goalie the server measured in the range: one game, one win. */
function measuredGoalie(playerId: number, name: string): HotPlayer {
  const scoring = { gs: 1, w: 1, l: 0, otl: 0, sho: 0, sa: 25, sv: 24, ga: 1 };
  return {
    name,
    teamAbbrev: 'BOS',
    games: 1,
    projection: {
      type: 'goalie',
      playerId,
      stats: {
        scoring: { ...scoring, gaa: 1, svPct: 0.96, winPct: 1, toi: 3600 },
        utility: { gp: 1 },
      },
    },
  };
}

/** What the range bar was last handed: Angular's spec reads these off the page's signals. */
function range(): GameRangeSelectorProps {
  const props = mocks.range.current;
  if (!props) {
    throw new Error('the range bar is not drawn');
  }
  return props;
}

/** What the table was last handed. */
function table(): HotPlayersTableProps & { instance: number } {
  const props = mocks.table.current;
  if (!props) {
    throw new Error('the table is not drawn');
  }
  return props;
}

/** Angular's `season()`, as the page names it to the table. */
function season(): number | undefined {
  return SEASONS.find((listed) => listed.label === table().seasonLabel)?.startYear;
}

function seasonSelect(): HTMLSelectElement {
  return screen.getByLabelText('Season');
}

/** Lets the requests the page made land, and what they set off run. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

describe('WhosHotComponent', () => {
  let seasonsAnswer: SplitSeasonListResponse = SUMMER;

  /** What the last visit left in this browser, or nothing on a first visit. */
  let stored: WhosHotSettings | null = null;

  /**
   * Whether that visit had synced a league. Most tests are about the board, which is only drawn
   * for one, so they get a league unless they say otherwise: a first visit as the page saves it
   * the moment the sync lands, or the stored settings with `LEAGUE` beside them.
   */
  let synced = true;

  const load = (): WhosHotSettings | null => {
    if (!synced) {
      return stored;
    }
    const visit = stored ?? ({ lastGames: FREE_PRESET.lastGames } as WhosHotSettings);
    return visit.yahooSync || visit.espnSync ? visit : { ...visit, yahooSync: LEAGUE };
  };

  /** The player pool, which the board is filled out from when a range reaches before game 1. */
  let pool: Player[] = [];

  /** Stands in for the live entitlement read, which is a fetch the page does not wait for. */
  function setEntitlement(change: Partial<EntitlementSnapshot>): void {
    entitlements.snapshot.set({ ...entitlements.snapshot.get(), ...change });
  }

  /** What the BFF says this environment serves, which the switch below follows. */
  function serveAvailableFilter(served: boolean): void {
    features.snapshot.set({
      settled: true,
      flags: { ...NO_FEATURES, whosHotAvailableFilter: served },
    });
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    localStorage.clear();
    resetReturnForTests();
    mocks.splits.mockReset();
    mocks.splits.mockImplementation(() => Promise.resolve([]));
    mocks.seasons.mockReset();
    mocks.seasons.mockImplementation(() => Promise.resolve(seasonsAnswer));
    mocks.save.mockReset();
    mocks.load.mockReset();
    mocks.load.mockImplementation(load);
    mocks.rosteredPlayerIds.mockReset();
    mocks.rosteredPlayerIds.mockImplementation(() => Promise.resolve(new Set<number>()));
    mocks.getPlayers.mockReset();
    mocks.getPlayers.mockImplementation(() => Promise.resolve(pool));
    mocks.range.current = undefined;
    mocks.table.current = undefined;
    mocks.sync.current = undefined;
    mocks.importButton.current = undefined;
    serveAvailableFilter(true);
    seasonsAnswer = SUMMER;
    stored = null;
    synced = true;
    pool = [];
    setEntitlement({ premium: false, loadState: 'loaded' });
  });

  /** Drawn, as Angular's `MockRender`: inside a router, with a query client of its own. */
  function render() {
    return renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <WhosHot />
      </QueryClientProvider>,
      '/whos-hot',
    );
  }

  /** Rendered, with the seasons and the effects that follow them given their turn. */
  async function renderSettled() {
    const view = render();
    await flush();
    return view;
  }

  /**
   * The drag tests count requests around a debounce, so they own the clock from the first render.
   * On real timers a busy machine let an earlier range's fetch land after the count was reset,
   * and a drag that went nowhere read as one request.
   */
  async function renderOnFakeTimers() {
    vi.useFakeTimers();
    const view = render();
    await settle();
    return view;
  }

  /** Lets the range's settle delay run out, then the effects the settled range triggers. */
  async function settle() {
    await act(() => vi.advanceTimersByTimeAsync(AFTER_THE_DRAG_MS));
  }

  /** What a handle, a pill or the table does to the page, as Angular's spec sets a signal. */
  function apply(change: () => void): void {
    act(change);
  }

  describe('the game range behind the paywall', () => {
    /** A range someone picked for themselves, which is the thing premium buys. */
    const customRange = () => ({ fromGame: 1, toGame: 82, lastGames: null }) as WhosHotSettings;

    it('opens on the last 5 games, which is the range a free account is held to', async () => {
      await renderSettled();

      expect(range().locked).toEqual(true);
      expect(range().lastGames).toEqual(5);
      expect(range().fromGame).toEqual(78);
      expect(range().toGame).toEqual(82);
    });

    it('puts a lapsed account back on the free range, rather than stranding it on a custom one', async () => {
      stored = customRange();

      await renderSettled();

      // The range is saved to the browser and outlives the subscription that bought it. Left
      // alone it would be a range they can no longer change, with every control that could
      // undo it switched off.
      expect(range().lastGames).toEqual(5);
      expect(range().fromGame).toEqual(78);
      expect(range().toGame).toEqual(82);
    });

    it('keeps a premium account on the range it stored', async () => {
      setEntitlement({ premium: true });
      stored = customRange();

      await renderSettled();

      expect(range().locked).toEqual(false);
      expect(range().lastGames).toEqual(null);
      expect(range().fromGame).toEqual(1);
      expect(range().toGame).toEqual(82);
    });

    it('waits for the entitlement to land before taking a stored range away', async () => {
      setEntitlement({ loadState: 'loading' });
      stored = customRange();

      await renderSettled();

      // The entitlement reads as non-premium until it lands, so acting on it early would snap a
      // paying subscriber's range back in the moment before their subscription is known.
      expect(range().fromGame).toEqual(1);

      act(() => setEntitlement({ premium: true, loadState: 'loaded' }));

      expect(range().fromGame).toEqual(1);
    });

    it('falls back once a failed entitlement read settles, rather than staying open on the error', async () => {
      setEntitlement({ loadState: 'loading' });
      stored = customRange();

      await renderSettled();

      act(() => setEntitlement({ loadState: 'error' }));

      expect(range().locked).toEqual(true);
      expect(range().fromGame).toEqual(78);
    });

    it('tells the range bar it is locked, rather than each of them asking separately', async () => {
      await renderSettled();

      expect(range().locked).toEqual(true);
    });
  });

  describe('the season the page measures', () => {
    it('opens on the season the server says has games, which is last season in the summer', async () => {
      await renderSettled();

      expect(season()).toEqual(2025);
      expect(range().scheduleLength).toEqual(82);
    });

    it('moves on to the new season by itself once it is underway', async () => {
      seasonsAnswer = NOVEMBER;

      await renderSettled();

      expect(season()).toEqual(2026);
    });

    it('measures 2026-27 against its own 84 games, not 2025-26 ones', async () => {
      await renderSettled();

      await userEvent.selectOptions(seasonSelect(), '2026');

      expect(range().scheduleLength).toEqual(84);
    });

    it('asks for the last 5 as a count in a season underway, where each team is on its own game', async () => {
      seasonsAnswer = NOVEMBER;

      await renderSettled();

      expect(mocks.splits).toHaveBeenCalledWith({ season: 2026, lastGames: 5 });
      // And the rail shows it where it falls, not at games 80-84, which nobody has played.
      expect(range().fromGame).toEqual(8);
      expect(range().toGame).toEqual(12);
    });

    it('remembers no season until the visitor picks one, so a summer visit does not pin it', async () => {
      await renderSettled();

      expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ season: null }));

      await userEvent.selectOptions(seasonSelect(), '2026');

      expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ season: 2026 }));
    });

    it('pulls a range kept from an 84-game season back inside an 82-game one', async () => {
      setEntitlement({ premium: true });
      stored = { season: 2025, fromGame: 80, toGame: 84, lastGames: null } as WhosHotSettings;

      await renderSettled();

      expect(range().toGame).toEqual(82);
    });
  });

  describe('a range carried into another season', () => {
    /** A premium account, so the range is the test's to set. */
    beforeEach(() => {
      setEntitlement({ premium: true });
    });

    const switchTo = async (year: number) => {
      await userEvent.selectOptions(seasonSelect(), String(year));
    };

    it('goes back to the last 5 in a season that has not reached the range yet', async () => {
      seasonsAnswer = OPENING_NIGHT;
      stored = { season: 2025, fromGame: 38, toGame: 59, lastGames: null } as WhosHotSettings;

      await renderSettled();
      expect([range().fromGame, range().toGame]).toEqual([38, 59]);

      await switchTo(2026);

      // Games 38-59 of a season one night old is a board with nobody on it.
      expect(range().lastGames).toEqual(5);
      expect([range().fromGame, range().toGame]).toEqual([0, 1]);
      expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ lastGames: 5 }));
    });

    it('does the same when the season the page follows moves on between visits', async () => {
      // Saved while the page followed 2025-26, read back once the server has moved on to 2026-27.
      seasonsAnswer = OPENING_NIGHT;
      stored = { season: null, fromGame: 38, toGame: 59, lastGames: null } as WhosHotSettings;

      await renderSettled();

      expect(season()).toEqual(2026);
      expect(range().lastGames).toEqual(5);
      // Checked before the first request, so the range it gave up is never asked about.
      expect(mocks.splits).toHaveBeenCalledTimes(1);
      expect(mocks.splits).toHaveBeenCalledWith({ season: 2026, lastGames: 5 });
    });

    it('keeps a range the season it moves to has reached', async () => {
      seasonsAnswer = NOVEMBER;
      stored = { season: 2025, fromGame: 5, toGame: 20, lastGames: null } as WhosHotSettings;

      await renderSettled();
      await switchTo(2026);

      // Twelve games in, games 5-20 still has games 5-12 to show.
      expect(range().lastGames).toEqual(null);
      expect([range().fromGame, range().toGame]).toEqual([5, 20]);
    });

    it('keeps the range in a season yet to start, which says so on the board itself', async () => {
      stored = { season: 2025, fromGame: 38, toGame: 59, lastGames: null } as WhosHotSettings;

      await renderSettled();
      await switchTo(2026);

      // A look at next season in the summer must not cost the range this one was read over.
      expect(range().lastGames).toEqual(null);
      expect([range().fromGame, range().toGame]).toEqual([38, 59]);

      await switchTo(2025);
      expect([range().fromGame, range().toGame]).toEqual([38, 59]);
    });

    it('leaves a handle dragged past the latest game where it was put', async () => {
      seasonsAnswer = NOVEMBER;
      stored = { season: 2026, fromGame: 1, toGame: 12, lastGames: null } as WhosHotSettings;

      await renderSettled();

      // Only a change of season is checked: the range moving within one is the visitor's own.
      apply(() => {
        range().onFromGameChange(30);
        range().onToGameChange(40);
      });

      expect(range().lastGames).toEqual(null);
      expect([range().fromGame, range().toGame]).toEqual([30, 40]);
    });

    it('draws the full season against the season it is shown in', async () => {
      seasonsAnswer = NOVEMBER;
      stored = {
        season: 2025,
        fromGame: 0,
        toGame: 82,
        lastGames: null,
        seasonSpan: 'fullSeason',
      } as WhosHotSettings;

      await renderSettled();
      expect([range().fromGame, range().toGame]).toEqual([0, 82]);

      await switchTo(2026);

      // Kept as games 0-82 it left out the last two of an 84-game season.
      expect(range().seasonSpan).toEqual('fullSeason');
      expect([range().fromGame, range().toGame]).toEqual([0, 84]);

      await switchTo(2025);
      expect([range().fromGame, range().toGame]).toEqual([0, 82]);
    });

    it('goes back to the last 5 from a second half the season has not reached', async () => {
      seasonsAnswer = NOVEMBER;
      stored = {
        season: 2025,
        fromGame: 42,
        toGame: 82,
        lastGames: null,
        seasonSpan: 'secondHalf',
      } as WhosHotSettings;

      await renderSettled();
      await switchTo(2026);

      // 2026-27's second half starts at game 43, and the furthest team has played twelve.
      expect(range().seasonSpan).toEqual(null);
      expect(range().lastGames).toEqual(5);
      expect([range().fromGame, range().toGame]).toEqual([8, 12]);
    });

    it('lets go of the season pill when a lapsed account is put back on the last 5', async () => {
      setEntitlement({ premium: false });
      stored = {
        fromGame: 0,
        toGame: 82,
        lastGames: null,
        seasonSpan: 'fullSeason',
      } as WhosHotSettings;

      await renderSettled();

      // Left kept, the pill would redraw the rail over the last 5 it was put back on.
      expect(range().seasonSpan).toEqual(null);
      expect(range().lastGames).toEqual(5);
      expect([range().fromGame, range().toGame]).toEqual([78, 82]);
    });
  });

  describe('players yet to play, early in a season', () => {
    const SWAYMAN = 3;
    const VASILEVSKIY = 2;

    /** Boston has played and Tampa has not; the server can only answer for Boston's goalie. */
    beforeEach(() => {
      pool = [
        poolGoalie(SWAYMAN, 'Jeremy Swayman', 'BOS'),
        poolGoalie(VASILEVSKIY, 'Andrei Vasilevskiy', 'TB'),
      ];
      mocks.splits.mockImplementation(() =>
        Promise.resolve([measuredGoalie(SWAYMAN, 'Jeremy Swayman')]),
      );
    });

    const boardIds = () => table().hotPlayers.map((hot) => hot.projection.playerId);

    it('opens the last 5 after one night on games 0-1, with the teams yet to play at zero', async () => {
      seasonsAnswer = OPENING_NIGHT;

      await renderSettled();

      expect(range().fromGame).toEqual(0);
      expect(range().toGame).toEqual(1);
      // Still asked as a count: the server resolves each team's own last 5.
      expect(mocks.splits).toHaveBeenCalledWith({ season: 2026, lastGames: 5 });
      // Drawn as 1-1, the board left Vasilevskiy off it entirely.
      expect(boardIds()).toEqual([SWAYMAN, VASILEVSKIY]);
      expect(table().hotPlayers[1].games).toEqual(0);
    });

    it('starts the last 5 at game 1 on the fifth night, and lists only who dressed', async () => {
      seasonsAnswer = FIFTH_NIGHT;

      await renderSettled();

      expect(range().fromGame).toEqual(1);
      expect(range().toGame).toEqual(5);
      expect(boardIds()).toEqual([SWAYMAN]);
    });

    it('asks the server from game 1 for a range the visitor starts before it', async () => {
      setEntitlement({ premium: true });
      seasonsAnswer = OPENING_NIGHT;
      stored = { fromGame: 0, toGame: 1, lastGames: null } as WhosHotSettings;

      await renderSettled();

      // The server measures games, and there is no game 0 to measure.
      expect(mocks.splits).toHaveBeenCalledWith({ season: 2026, fromGame: 1, toGame: 1 });
      expect(boardIds()).toEqual([SWAYMAN, VASILEVSKIY]);
    });

    it('still says a season has not started, rather than listing the pool at zero', async () => {
      setEntitlement({ premium: true });
      mocks.splits.mockImplementation(() => Promise.resolve([]));
      stored = { season: 2026, fromGame: 0, toGame: 10, lastGames: null } as WhosHotSettings;

      await renderSettled();

      // Angular's `includesPlayersYetToPlay()` is read by what it does: with the pool of two
      // above, a board that included the players yet to play would list both at zero.
      expect(range().fromGame).toEqual(0);
      expect(table().hotPlayers).toEqual([]);
    });
  });

  describe('the minimum-games filter against a range that moved under it', () => {
    /** A premium account, so the range is the test's to move. */
    beforeEach(() => {
      setEntitlement({ premium: true });
    });

    it('never asks for more games than the range holds', async () => {
      stored = { fromGame: 1, toGame: 82, perGame: true, minGames: 25 } as WhosHotSettings;

      await renderSettled();
      expect(table().minGames).toEqual(25);

      // The same minimum against a stretch that cannot contain it would drop every player and
      // leave the leaderboard empty for a reason nothing on screen explains.
      apply(() => range().onFromGameChange(60));

      expect(table().minGames).toEqual(23);
    });

    it('keeps the minimum the user chose, so widening the range brings it back', async () => {
      stored = { fromGame: 1, toGame: 82, perGame: true, minGames: 25 } as WhosHotSettings;

      await renderSettled();

      // A drag passes through every narrow range on its way to a wide one, so clamping the
      // stored number itself would let the trip destroy the setting.
      apply(() => range().onFromGameChange(80));
      expect(table().minGames).toEqual(3);

      apply(() => range().onFromGameChange(1));

      expect(range().minGames).toEqual(25);
      expect(table().minGames).toEqual(25);
    });

    it('shows the chosen minimum in the range bar and filters the table by the clamped one', async () => {
      stored = { fromGame: 1, toGame: 82, perGame: true, minGames: 25 } as WhosHotSettings;

      await renderSettled();
      apply(() => range().onFromGameChange(60));

      // Moving the range must not change the number in the box; only the filter behind it
      // is held to what the narrower stretch can contain.
      expect(range().minGames).toEqual(25);
      expect(table().minGames).toEqual(23);
    });

    it('counts no game for a start before the first one', async () => {
      stored = { fromGame: 0, toGame: 3, perGame: true, minGames: 25 } as WhosHotSettings;

      await renderSettled();

      expect(table().minGames).toEqual(3);
    });

    it('clamps a stored minimum against the range stored beside it', async () => {
      stored = { fromGame: 73, toGame: 82, perGame: true, minGames: 40 } as WhosHotSettings;

      await renderSettled();

      expect(table().minGames).toEqual(10);
    });
  });

  it('names the season dropdown with a label the pointer can reach, not just a screen reader', () => {
    const { container } = render();

    const label = container.querySelector<HTMLLabelElement>('label.season-label');
    const select = container.querySelector<HTMLSelectElement>('select.season-select');

    expect(label?.textContent.trim()).toEqual('Season');
    // `for` and `id` rather than an aria-label: clicking the word focuses the control, and
    // the name is on screen for everyone rather than only for assistive tech.
    expect(label?.htmlFor).toEqual(select?.id);
    expect(select?.getAttribute('aria-label')).toEqual(null);
  });

  it('asks for the season beside the page title, not inside the range bar', () => {
    const { container } = render();

    // It frames every number on the page rather than only the stretch of games picked below it.
    const header = container.querySelector('.page-header');

    expect(header?.querySelector('select.season-select')).toBeTruthy();
  });

  it('picks the season by the year it starts in, which is what the splits API takes', async () => {
    render();

    await userEvent.selectOptions(seasonSelect(), '2026');

    expect(season()).toEqual(2026);
  });

  it('ignores a season that is not a number rather than asking for an unnamed one', async () => {
    await renderSettled();

    // No option has an empty value, so the event is written by hand, as Angular's spec writes it.
    fireEvent.change(seasonSelect(), { target: { value: '' } });

    expect(season()).toEqual(2025);
  });

  it('spends one request on the range a drag lands on, not on every game it passes', async () => {
    setEntitlement({ premium: true });
    await renderOnFakeTimers();
    // A handle moving is what turns "the last 5" into an explicit range.
    apply(() => range().onLastGamesChange(null));
    await settle();
    mocks.splits.mockClear();

    for (let game = 60; game >= 40; game--) {
      apply(() => range().onFromGameChange(game));
    }
    await settle();

    expect(mocks.splits).toHaveBeenCalledTimes(1);
    expect(mocks.splits.mock.calls[0][0]).toEqual(
      expect.objectContaining({ fromGame: 40, toGame: range().toGame }),
    );
  });

  it('asks for nothing at all when a drag ends back where it started', async () => {
    setEntitlement({ premium: true });
    await renderOnFakeTimers();
    apply(() => range().onLastGamesChange(null));
    await settle();
    const started = range().fromGame;
    mocks.splits.mockClear();

    for (const game of [started - 1, started - 2, started - 1, started]) {
      apply(() => range().onFromGameChange(game));
    }
    await settle();

    expect(mocks.splits).not.toHaveBeenCalled();
  });
  it('keeps the table, and the filters it holds, while a new range loads', async () => {
    setEntitlement({ premium: true });
    await renderOnFakeTimers();
    const before = table().instance;
    expect(table().rowsPending).toBe(false);

    const answer = Promise.withResolvers<HotPlayer[]>();
    mocks.splits.mockReturnValueOnce(answer.promise);
    apply(() => range().onLastGamesChange(10));
    await settle();

    // Mid-fetch: the rows wait, the table does not go anywhere.
    expect(table().instance).toBe(before);
    expect(table().rowsPending).toBe(true);

    answer.resolve([]);
    await settle();

    expect(table().instance).toBe(before);
    expect(table().rowsPending).toBe(false);
  });

  describe('before a league is synced', () => {
    beforeEach(() => {
      synced = false;
    });

    it('asks for a league in place of the range and the board', async () => {
      const { container } = await renderSettled();

      expect(container.querySelector('.league-prompt')).not.toBeNull();
      expect(container.querySelector('app-game-range-selector')).toBeNull();
      expect(container.querySelector('app-hot-players-table')).toBeNull();
    });

    it('measures nothing until there is a league to rank by', async () => {
      await renderSettled();

      expect(mocks.splits).not.toHaveBeenCalled();
    });

    it('opens the sync dialog from the prompt', async () => {
      const { container } = await renderSettled();

      await userEvent.click(screen.getByRole('button', { name: 'Sync league' }));

      expect(container.querySelector('app-league-sync-dialog')).not.toBeNull();
    });

    it('draws the board once a league lands, and measures the range', async () => {
      const { container } = await renderSettled();

      // Angular's spec sets the Yahoo stamp; here the import that sets it lands.
      await userEvent.click(screen.getByRole('button', { name: 'Sync league' }));
      act(() =>
        mocks.sync.current?.onYahooSynced?.({
          leagueName: LEAGUE.leagueName,
          leagueKey: LEAGUE.leagueKey,
          settings: {
            scoringType: 'points',
            activeScoringColumns: ['g', 'a'],
            activeUtilityColumns: ['gp'],
            rosterSlots: DEFAULT_ROSTER_SLOTS,
            unsupportedRosterCodes: [],
            unsupportedStats: [],
          },
        }),
      );
      await flush();

      expect(container.querySelector('.league-prompt')).toBeNull();
      expect(container.querySelector('app-hot-players-table')).not.toBeNull();
      expect(mocks.splits).toHaveBeenCalled();
    });

    it('goes back to asking once the league is disconnected', async () => {
      synced = true;
      const { container } = await renderSettled();

      // Angular's spec calls `disconnectLeague()` with its default cause, the Disconnect button.
      await userEvent.click(screen.getByRole('button', { name: 'League' }));
      act(() => mocks.sync.current?.onDisconnected?.('button'));

      expect(container.querySelector('.league-prompt')).not.toBeNull();
      expect(container.querySelector('app-hot-players-table')).toBeNull();
    });
  });

  describe("a category league's goalie minimum", () => {
    it('is the same share of the last 5 as 30 is of a season, so a starter qualifies', async () => {
      await renderSettled();

      expect(range().lastGames).toEqual(5);
      expect(table().minGoalieGames).toEqual(2);
    });

    it('is the season-long 30 over a whole season', async () => {
      setEntitlement({ premium: true });
      stored = { season: 2026, fromGame: 1, toGame: 84, lastGames: null } as WhosHotSettings;
      seasonsAnswer = NOVEMBER;

      await renderSettled();

      expect(table().minGoalieGames).toEqual(30);
    });
  });

  describe('available players only', () => {
    const YAHOO = { leagueName: 'HHL', leagueKey: '465.l.9', syncedAt: 't' };
    const ESPN = { leagueName: 'Puck Club', leagueId: '123', syncedAt: 't' };

    it('asks nothing of a league before one is synced', async () => {
      synced = false;
      stored = { fromGame: 1, toGame: 82, availableOnly: true } as WhosHotSettings;
      await renderSettled();

      expect(mocks.rosteredPlayerIds).not.toHaveBeenCalled();
    });

    it('is not offered where the environment does not serve it', async () => {
      serveAvailableFilter(false);
      stored = {
        fromGame: 1,
        toGame: 82,
        yahooSync: YAHOO,
        availableOnly: true,
      } as WhosHotSettings;
      await renderSettled();

      expect(table().availableFilter).toBe(false);
      expect(mocks.rosteredPlayerIds).not.toHaveBeenCalled();
    });

    it('asks nothing of the league while the switch is off', async () => {
      stored = { fromGame: 1, toGame: 82, yahooSync: YAHOO } as WhosHotSettings;
      await renderSettled();

      expect(table().availableFilter).toBe(true);
      expect(mocks.rosteredPlayerIds).not.toHaveBeenCalled();
      expect(table().rosteredPlayerIds).toBeNull();
    });

    it("hands the table a Yahoo league's rostered players once the switch is on", async () => {
      mocks.rosteredPlayerIds.mockImplementation(() => Promise.resolve(new Set([6743, 7109])));
      stored = {
        fromGame: 1,
        toGame: 82,
        yahooSync: YAHOO,
        availableOnly: true,
      } as WhosHotSettings;
      await renderSettled();

      expect(mocks.rosteredPlayerIds).toHaveBeenCalledWith({
        platform: 'YAHOO',
        leagueId: '465.l.9',
      });
      expect(table().rosteredPlayerIds).toEqual(new Set([6743, 7109]));
    });

    it('asks an ESPN league by its id', async () => {
      stored = { fromGame: 1, toGame: 82, espnSync: ESPN, availableOnly: true } as WhosHotSettings;
      await renderSettled();

      expect(mocks.rosteredPlayerIds).toHaveBeenCalledWith({ platform: 'ESPN', leagueId: '123' });
    });

    it('remembers the switch between visits', async () => {
      stored = { fromGame: 1, toGame: 82, yahooSync: YAHOO } as WhosHotSettings;
      await renderSettled();

      apply(() => table().onAvailableOnlyChange?.(true));
      await flush();

      expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ availableOnly: true }));
    });

    it('reads the rosters again when the same league is synced again', async () => {
      stored = {
        fromGame: 1,
        toGame: 82,
        yahooSync: YAHOO,
        availableOnly: true,
      } as WhosHotSettings;
      await renderSettled();
      expect(mocks.rosteredPlayerIds).toHaveBeenCalledTimes(1);

      // Angular's resource is handed a new league with each sync, so a re-sync asks again.
      await userEvent.click(screen.getByRole('button', { name: 'League' }));
      act(() =>
        mocks.sync.current?.onYahooSynced?.({
          leagueName: YAHOO.leagueName,
          leagueKey: YAHOO.leagueKey,
          settings: {
            scoringType: 'points',
            activeScoringColumns: ['g', 'a'],
            activeUtilityColumns: ['gp'],
            rosterSlots: DEFAULT_ROSTER_SLOTS,
            unsupportedRosterCodes: [],
            unsupportedStats: [],
          },
        }),
      );
      await flush();

      expect(mocks.rosteredPlayerIds).toHaveBeenCalledTimes(2);
    });
  });

  // Not in Angular's spec: there a failed pool or measured read throws out of the template (an
  // errored resource's `value()` throws), so the board sits on its spinner; the seasons and the
  // rosters, read through `hasValue()`, show the error. See REACT-MIGRATION.md, "Where React differs".
  describe('a failed load', () => {
    it('says the leaderboard could not load, with a retry, when the measured lines fail', async () => {
      mocks.splits.mockImplementation(() => Promise.reject(new Error('down')));
      await renderSettled();

      expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();
      expect(table().rowsPending).toBe(true);

      mocks.splits.mockImplementation(() => Promise.resolve([]));
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await flush();

      expect(screen.queryByText("Couldn't load the leaderboard")).toBeNull();
    });

    it('keeps the error up while a retry is under way, as a reloading resource keeps its failure', async () => {
      mocks.seasons.mockImplementation(() => Promise.reject(new Error('down')));
      await renderSettled();
      expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();

      let answer: ((seasons: SplitSeasonListResponse) => void) | undefined;
      mocks.seasons.mockImplementation(
        () => new Promise<SplitSeasonListResponse>((resolve) => (answer = resolve)),
      );
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await flush();

      expect(mocks.seasons).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();

      await act(async () => answer?.(SUMMER));
      await flush();

      expect(screen.queryByText("Couldn't load the leaderboard")).toBeNull();
    });

    it('reads a failed range again, rather than show its old failure, on a return while another range is out', async () => {
      setEntitlement({ premium: true });
      mocks.splits.mockImplementation(() => Promise.reject(new Error('down')));
      await renderOnFakeTimers();
      expect(screen.getByText("Couldn't load the leaderboard")).toBeTruthy();

      // The last 10: a read that has not answered yet.
      mocks.splits.mockImplementation(() => new Promise<HotPlayer[]>(() => undefined));
      apply(() => range().onLastGamesChange(10));
      await settle();
      expect(screen.queryByText("Couldn't load the leaderboard")).toBeNull();

      // Back to the last 5 while it is still out: the last 5 are read again, as a resource whose
      // params change has no error left, and nothing has failed yet.
      mocks.splits.mockClear();
      apply(() => range().onLastGamesChange(5));
      await settle();

      expect(mocks.splits).toHaveBeenCalledWith(expect.objectContaining({ lastGames: 5 }));
      expect(screen.queryByText("Couldn't load the leaderboard")).toBeNull();
      expect(table().rowsPending).toBe(true);
    });
  });
});
