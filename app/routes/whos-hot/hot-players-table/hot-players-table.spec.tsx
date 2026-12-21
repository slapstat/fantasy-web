import { act, fireEvent, render } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_STAT_WEIGHTS,
} from '../../../../src/app/draft-projection/projection-defaults';
import { DEFAULT_DECIMAL_SETTINGS } from '../../../../src/app/draft-projection/projection-settings-section/model';
import { sortIndicatorFor } from '../../../../src/app/draft-projection/player-projections-table/projections-table-header/projections-table-header-rules';
import type { Player } from '../../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../../src/app/models/position.model';
import type { ActiveColumns } from '../../../../src/app/models/projection.model';
import type {
  ScoringStatKey,
  SkaterUtilityStatKey,
} from '../../../../src/app/models/stat-key.model';
import { decimalNumber } from '../../../../src/app/pipes/decimal-number';
import { ActiveColumnRules } from '../../../../src/app/services/active-columns';
import { PositionFilterRules } from '../../../../src/app/services/position-filter';
import { ProjectionCalculation } from '../../../../src/app/services/projection-calculation';
import { StatInfo } from '../../../../src/app/services/stat-info';
import type { HotPlayer } from '../../../../src/app/services/whos-hot-splits';
import { HotPlayersRanking } from '../../../../src/app/whos-hot/hot-players-table/hot-players-ranking';
import { loadPopovers } from '../../../shared/popover/popover';
import { loadTooltips } from '../../../shared/tooltip/tooltip';
import { HotPlayersTable, type HotPlayersTableProps } from './hot-players-table';

// Angular's hot-players-table.spec.ts, case for case. Where Angular's reads a signal or calls a
// method of the component, this one asks the drawn table the same question: the rows it shows,
// the cells in them and the count under them.

vi.mock('../../../shared/icon/icon', () => ({
  Icon: ({ name }: { name: string }) => <app-icon data-name={name} />,
}));

const SKATER_STATS = {
  goals: 10,
  assists: 20,
  points: 30,
  plusMinus: 5,
  pim: 8,
  ppg: 3,
  ppa: 6,
  ppp: 9,
  shg: 0,
  sha: 0,
  shp: 0,
  stpg: 3,
  stpa: 6,
  stp: 9,
  gwg: 2,
  hatTricks: 1,
  sog: 60,
  shPct: 16.7,
  fw: 100,
  fl: 80,
  hits: 24,
  blocks: 12,
  defPoints: 0,
  shifts: 900,
  toi: 60000,
};

function skater(playerId: number, games: number, goals = 10, toiPerGame = 1200): HotPlayer {
  return {
    name: `Skater ${playerId}`,
    teamAbbrev: 'EDM',
    games,
    firstTeamGame: 63,
    lastTeamGame: 82,
    projection: {
      type: 'skater',
      playerId,
      stats: {
        scoring: { ...SKATER_STATS, goals },
        utility: { gp: games, toiPerGame },
      },
    },
  };
}

function player(playerId: number, positions: SkaterPosition[] = ['C']): Player {
  return {
    type: 'skater',
    id: playerId,
    name: `Skater ${playerId}`,
    teamAbbrev: 'EDM',
    positions: new Set(positions),
    stats: { scoring: SKATER_STATS, utility: { gp: 82, toiPerGame: 1200 } },
  };
}

const all = <E extends Element = HTMLElement>(root: ParentNode, selector: string): E[] => [
  ...root.querySelectorAll<E>(selector),
];

describe('HotPlayersTable', () => {
  beforeAll(async () => {
    await Promise.all([loadPopovers(), loadTooltips()]);
  });

  const activeColumns: ActiveColumns = {
    scoring: new Set<ScoringStatKey>(['goals', 'assists', 'hits', 'blocks']),
    utility: new Set<SkaterUtilityStatKey>(['gp']),
  };

  const props = (
    hotPlayers: HotPlayer[],
    overrides: Partial<HotPlayersTableProps> = {},
  ): HotPlayersTableProps => ({
    hotPlayers,
    players: hotPlayers.map((hot) => player(hot.projection.playerId)),
    activeColumns,
    scoringType: 'points',
    statWeights: DEFAULT_STAT_WEIGHTS,
    perGame: false,
    minGames: 1,
    syncedLeagueName: null,
    seasonLabel: '2025-26',
    ...overrides,
  });

  /** The table as Angular's spec renders it, with what the page would hand it. */
  const draw = (hotPlayers: HotPlayer[], overrides: Partial<HotPlayersTableProps> = {}) => {
    const view = render(<HotPlayersTable {...props(hotPlayers, overrides)} />);
    return { ...view, root: view.container };
  };

  /** The board's rows, top to bottom, by the id each one names. */
  const shownIds = (root: HTMLElement) =>
    all(root, 'tbody tr .player-name-full').map((name) =>
      Number(name.textContent.replace('Skater ', '')),
    );

  /** "Showing N of M": the M, which is how many players survive the filters. */
  const matchingCount = (root: HTMLElement) => {
    const count = root.querySelector('.result-count');
    if (!count) {
      return root.querySelector('.table-empty')?.textContent.includes('No players match')
        ? 0
        : null;
    }
    return Number(/of (\d+)/.exec(count.textContent)![1]);
  };

  /** Each row's cells, keyed by the stat its column shows. */
  const statCells = (root: HTMLElement, columns: readonly string[]) =>
    all(root, 'tbody tr').map(
      (row) =>
        new Map(
          all(row, 'td.stat-cell').map((cell, index) => [columns[index], cell.textContent.trim()]),
        ),
    );

  /** The stat columns `columns` draws, in the order the header puts them. */
  const columnsOf = (columns: ActiveColumns): string[] => {
    const shown = new ActiveColumnRules(
      new PositionFilterRules(),
      new StatInfo(),
    ).filterAndSortActiveColumns(columns, 'ALL');
    return [...shown.utility, ...shown.scoring];
  };
  const COLUMNS = columnsOf(activeColumns);

  /** Presses a column's heading, as the header's sort button does. */
  const sortBy = (root: HTMLElement, label: string) => {
    const button = all(root, 'button.th-sort').find((each) => each.textContent.trim() === label);
    fireEvent.click(button!);
  };

  const searchFor = (root: HTMLElement, term: string) => {
    const box = root.querySelector<HTMLInputElement>('#hot-player-search')!;
    act(() => box.focus());
    fireEvent.input(box, { target: { value: term } });
  };

  const choose = (root: HTMLElement, selector: string, value: string) => {
    fireEvent.change(root.querySelector<HTMLSelectElement>(selector)!, { target: { value } });
  };

  /** The summary column's value for the row naming `id`. */
  const summaryOf = (root: HTMLElement, id: number) =>
    all(root, 'tbody tr')
      .find((row) => row.querySelector('.player-name-full')?.textContent === `Skater ${id}`)
      ?.querySelector('td.fan-pts-col')?.textContent;

  it('tells an empty season apart from a filter that matched nobody', () => {
    // Nothing came back at all: a season on the dropdown that has not been played yet.
    const empty = draw([]);
    expect(empty.root.querySelector('.table-empty')?.textContent).toEqual(
      'No games have been played in the 2025-26 season yet.',
    );
    expect(empty.root.querySelector('table')).toBeNull();
    empty.unmount();

    const filteredOut = draw([skater(1, 20)]);
    searchFor(filteredOut.root, 'nobody by that name');

    expect(filteredOut.root.querySelector('table')).not.toBeNull();
    expect(matchingCount(filteredOut.root)).toEqual(0);
  });

  describe('while its rows are pending', () => {
    const pending = (rowsPending: boolean) => (
      <HotPlayersTable
        hotPlayers={[skater(1, 20)]}
        players={[player(1)]}
        activeColumns={activeColumns}
        scoringType="points"
        statWeights={DEFAULT_STAT_WEIGHTS}
        seasonLabel="2025-26"
        rowsPending={rowsPending}
        status={
          <p table-status="" className="status">
            Loading
          </p>
        }
      />
    );

    it('shows the page status in place of the rows, and keeps the toolbar', () => {
      const { container } = render(pending(true));

      expect(container.querySelector('.status')?.textContent).toContain('Loading');
      expect(container.querySelector('table')).toBeNull();
      expect(container.querySelector('app-position-filter')).not.toBeNull();
    });

    it('keeps the filters it was given once the rows come back', () => {
      const { container, rerender } = render(pending(false));
      const table = container.querySelector('app-hot-players-table');
      choose(container, 'app-position-filter select', 'D');
      choose(container, '#team-filter', 'EDM');
      searchFor(container, 'Skater');

      rerender(pending(true));
      rerender(pending(false));

      expect(container.querySelector('app-hot-players-table')).toBe(table);
      expect(
        container.querySelector<HTMLSelectElement>('app-position-filter select')!.value,
      ).toEqual('D');
      expect(container.querySelector<HTMLSelectElement>('#team-filter')!.value).toEqual('EDM');
      expect(container.querySelector<HTMLInputElement>('#hot-player-search')!.value).toEqual(
        'Skater',
      );
      expect(container.querySelector('.status')).toBeNull();
    });
  });

  describe('headshots', () => {
    const drawWithPlayers = (players: Player[]) =>
      all(draw([skater(1, 20), skater(2, 20)], { players }).root, 'app-player-headshot').length;

    it('draws none while no player has a picture', () => {
      expect(drawWithPlayers([player(1), player(2)])).toEqual(0);
    });

    it('draws one on every row once any player has a picture', () => {
      expect(
        drawWithPlayers([{ ...player(1), headshot: 'https://cdn.test/1.png' }, player(2)]),
      ).toEqual(2);
    });
  });

  // The same coloured chips the editor and the draft board draw, rather than "(C/LW)" in words.
  it("draws each row's positions as chips, and none for a skater the pool does not hold", () => {
    const { root } = draw([skater(1, 20, 12), skater(2, 20, 10), skater(3, 20, 8)], {
      players: [player(1, ['C', 'LW']), player(2, ['D'])],
    });

    expect(
      all(root, 'app-position-chips').map((chips) =>
        all(chips, '.pos-chip').map((chip) => chip.textContent),
      ),
    ).toEqual([['C', 'LW'], ['D'], []]);
  });

  // The crest stands in for the abbreviation, so it is the one that names the club to a screen
  // reader; a row without a club draws neither.
  it("draws each row's club as a crest that carries the club's name", () => {
    const { root } = draw(
      [
        skater(1, 20, 12),
        { ...skater(2, 20, 10), teamAbbrev: 'TOR' },
        { ...skater(3, 20, 8), teamAbbrev: '' },
      ],
      { players: [player(1), player(2), player(3)] },
    );

    expect(
      all(root, 'app-team-logo img').map((logo) => [
        logo.getAttribute('src'),
        logo.getAttribute('alt'),
      ]),
    ).toEqual([
      [expect.stringContaining('/EDM_light.svg'), 'EDM'],
      [expect.stringContaining('/TOR_light.svg'), 'TOR'],
    ]);
    // Left of the name, not under it: the crest leads the cell and the identity follows.
    const named = (child: Element) =>
      ['player-team', 'player-headshot', 'player-identity'].find((name) =>
        child.classList.contains(name),
      );
    expect(
      all(root, '.player-name-content').map((cell) => Array.from(cell.children).map(named)),
    ).toEqual([
      ['player-team', 'player-identity'],
      ['player-team', 'player-identity'],
      ['player-identity'],
    ]);
    expect(all(root, '.player-meta app-team-logo')).toEqual([]);
  });

  it('draws no league controls of its own: scoring, size and stats come from the sync', () => {
    const { root } = draw([skater(1, 20)], { syncedLeagueName: 'My league' });

    expect(all(root, '.league-controls button').map((button) => button.textContent.trim())).toEqual(
      [],
    );
  });

  it('ranks by z-score in a category league', () => {
    const hotPlayers = [skater(1, 20)];
    const { root } = draw(hotPlayers, { scoringType: 'category' });

    const ranking = new HotPlayersRanking(
      new ProjectionCalculation(),
      new PositionFilterRules(),
      new StatInfo(),
    );
    const [ranked] = ranking.rank(
      hotPlayers,
      hotPlayers.map((hot) => hot.projection),
      {
        statWeights: DEFAULT_STAT_WEIGHTS,
        activeColumns,
        scoringType: 'category',
        leagueSize: DEFAULT_LEAGUE_SIZE,
        rosterSlots: DEFAULT_ROSTER_SLOTS,
        minGoalieGames: DEFAULT_MIN_GOALIE_GAMES,
      },
    );
    expect(summaryOf(root, 1)).toEqual(decimalNumber(ranked.score.zScore, '1.0-2'));
    expect(summaryOf(root, 1)).not.toEqual(decimalNumber(ranked.score.fantasyPoints, '1.0-2'));
  });

  it('ranks by total fantasy points by default', () => {
    const { root } = draw([skater(1, 20, 5), skater(2, 20, 15)]);

    expect(shownIds(root)[0]).toEqual(2);
  });

  it('divides counting stats by games played in the per-game view', () => {
    const { root } = draw([skater(1, 20, 10)], { perGame: true });
    const [cells] = statCells(root, COLUMNS);

    expect(Number(cells.get('goals'))).toBeCloseTo(0.5);
    expect(Number(cells.get('hits'))).toBeCloseTo(1.2);
  });

  it('leaves rate stats alone in the per-game view — a percentage is already a ratio', () => {
    // Drawn here, so the cell can be read: Angular's case reads the value off the component.
    const withShPct: ActiveColumns = {
      ...activeColumns,
      scoring: new Set<ScoringStatKey>([...activeColumns.scoring, 'shPct']),
    };
    const { root } = draw([skater(1, 20)], { perGame: true, activeColumns: withShPct });
    const [cells] = statCells(root, columnsOf(withShPct));

    expect(Number(cells.get('shPct'))).toEqual(SKATER_STATS.shPct);
  });

  it('lets a part-time player out-rank an ironman once measured per game', () => {
    const partTime = skater(1, 10, 12);
    const ironman = skater(2, 20, 16);

    const totals = draw([partTime, ironman]);
    expect(shownIds(totals.root)[0]).toEqual(2);
    totals.unmount();

    const perGame = draw([partTime, ironman], { perGame: true });
    expect(shownIds(perGame.root)[0]).toEqual(1);
  });

  it('drops players below the minimum-games threshold entirely', () => {
    const { root } = draw([skater(1, 3), skater(2, 20)], { perGame: true, minGames: 5 });

    expect(matchingCount(root)).toEqual(1);
    expect(shownIds(root)[0]).toEqual(2);
  });

  it('ignores the minimum-games threshold while the leaderboard shows totals', () => {
    const { root } = draw([skater(1, 3), skater(2, 20)], { minGames: 5 });

    expect(matchingCount(root)).toEqual(2);
  });

  it('shows games played from the range, not the season', () => {
    const { root } = draw([skater(1, 14)]);

    expect(statCells(root, COLUMNS)[0].get('gp')).toEqual('14');
  });

  it('sorts by a stat column and flips direction when clicked again', () => {
    const { root } = draw([skater(1, 20, 5), skater(2, 20, 15)]);

    sortBy(root, 'Goals');
    expect(shownIds(root)[0]).toEqual(2);

    sortBy(root, 'Goals');
    expect(shownIds(root)[0]).toEqual(1);
  });

  it('filters by search term', () => {
    const { root } = draw([skater(1, 20), skater(2, 20)]);

    searchFor(root, 'Skater 2');

    expect(matchingCount(root)).toEqual(1);
  });

  it('shows only the picked players while any are picked', () => {
    const { root } = draw([skater(1, 20), skater(2, 20), skater(3, 20)]);

    for (const name of ['Skater 1', 'Skater 3']) {
      searchFor(root, name);
      fireEvent.click(all(root, '[role="option"]')[0]);
    }

    expect(shownIds(root)).toEqual([1, 3]);
  });

  it('gives per-game counting stats enough decimals to stay distinguishable', () => {
    const totals = draw([skater(1, 20)]);
    expect(statCells(totals.root, COLUMNS)[0].get('goals')).toEqual('10');
    totals.unmount();

    const perGame = draw([skater(1, 20)], { perGame: true });
    expect(statCells(perGame.root, COLUMNS)[0].get('goals')).toEqual('0.50');
  });

  it('keeps games played whole in the per-game view, since it is never divided', () => {
    const { root } = draw([skater(1, 20)], { perGame: true });

    expect(statCells(root, COLUMNS)[0].get('gp')).toEqual('20');
  });

  it('shows a column as many decimals as it is set to, trailing zeros included', () => {
    // Drawn here, so the cell can be read: Angular's case asks the component for the format.
    const withSog: ActiveColumns = {
      ...activeColumns,
      scoring: new Set<ScoringStatKey>([...activeColumns.scoring, 'sog']),
    };
    const columns = columnsOf(withSog);
    const { root, rerender } = draw([skater(1, 20)], { activeColumns: withSog });
    expect(statCells(root, columns)[0].get('sog')).toEqual('60');

    rerender(
      <HotPlayersTable
        {...props([skater(1, 20)], {
          activeColumns: withSog,
          decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, sog: 3 },
        })}
      />,
    );

    expect(statCells(root, columns)[0].get('sog')).toEqual('60.000');
  });

  it('offers only the teams present in the range', () => {
    const { root } = draw([skater(1, 20)]);

    expect(
      all<HTMLOptionElement>(root, '#team-filter option')
        .map((option) => option.value)
        .filter((value) => value !== 'ALL'),
    ).toEqual(['EDM']);
  });

  it('renders a row per ranked player, with the range games and no editable stat inputs', () => {
    const { root } = draw([skater(1, 20, 5), skater(2, 14, 15)]);

    const rows = all(root, 'tbody tr');
    expect(rows).toHaveLength(2);

    const firstRow = rows[0];
    expect(firstRow.textContent).toContain('Skater 2');
    // Games played is the GP column and nothing else — it used to be repeated as a pill
    // beside the name, which said the same thing twice in the one cell that has least room.
    expect(root.querySelector('tbody tr td.col-gp')?.textContent.trim()).toEqual('14');
    expect(firstRow.textContent).not.toContain('14 GP');
    // The measurement already happened, so nothing in the body is editable.
    expect(firstRow.querySelectorAll('input')).toHaveLength(0);
  });

  it('tells the header that GP here is counted over the chosen range, not a season', () => {
    const { root } = draw([skater(1, 20)]);

    // The heading is the same 'GP' the projection editor shows, where it means games in a
    // year. Only the caller knows this one was measured over a stretch of the schedule.
    const heading = all(root, 'button.th-sort').find((button) => button.textContent === 'GP');
    const id = heading?.getAttribute('aria-describedby');
    expect(id ? document.getElementById(id)?.textContent : null).toEqual(
      'Games Played, games within the selected game range',
    );
  });

  it('marks every stat cell, and only those, to end on the line its heading ends on', () => {
    const { root } = draw([skater(1, 20)]);

    // The shared header right-aligns its labels at --stat-value-inset; `stat-cell` is what
    // puts the values there too. Centred, they sat half a column left of their headings.
    const cells = all(root, 'tbody tr td');
    const marked = cells.filter((cell) => cell.classList.contains('stat-cell'));
    expect(marked).toHaveLength(activeColumns.utility.size + activeColumns.scoring.size);
    expect(cells[0].classList.contains('stat-cell')).toEqual(false);
    expect(cells[1].classList.contains('stat-cell')).toEqual(false);
    expect(cells[cells.length - 1].classList.contains('stat-cell')).toEqual(false);
  });

  it('marks the summary cell as the pinned column so it paints over the scrolled stats', () => {
    const { root } = draw([skater(1, 20)]);

    // `fan-pts-col` is what styles.css pins to the right edge above 1024px, and what it
    // hands the z-index and gold edge to. Renaming it leaves the cell sticky but flat and
    // transparent, and the stat columns scroll visibly through the total.
    const summary = root.querySelector('tbody tr td:last-child')!;
    expect(summary.classList.contains('fan-pts-col')).toEqual(true);
  });

  it('shows the empty state rather than a bare table when nothing qualifies', () => {
    const { root } = draw([skater(1, 2)], { perGame: true, minGames: 10 });

    expect(all(root, 'tbody tr')).toHaveLength(0);
    expect(root.querySelector('.table-empty')?.textContent).toContain('No players match');
  });

  describe('time on ice per game', () => {
    const withToi = (hotPlayers: HotPlayer[], perGame = false) =>
      draw(hotPlayers, {
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals']),
          utility: new Set<SkaterUtilityStatKey>(['gp', 'toiPerGame']),
        },
        perGame,
      }).root;

    it('is a column of its own, shown as a clock rather than a count', () => {
      const root = withToi([skater(1, 20)]);

      expect(
        all(root, 'thead th.col-utility button.th-sort').map((button) => button.textContent),
      ).toEqual(['GP', 'TOI/G']);
      // 1200 seconds is twenty minutes a night, not a count of twelve hundred of anything.
      expect(root.querySelector('tbody tr td.col-toiPerGame')?.textContent.trim()).toEqual('20:00');
    });

    it('is already a per-game number, so the per-game view must not divide it again', () => {
      const root = withToi([skater(1, 20)], true);

      expect(root.querySelector('tbody tr td.col-toiPerGame')?.textContent.trim()).toEqual('20:00');
    });

    it('sorts on it like any other column', () => {
      const root = withToi([skater(1, 20, 10, 900), skater(2, 20, 10, 1500)]);

      sortBy(root, 'TOI/G');
      expect(shownIds(root)[0]).toEqual(2);

      sortBy(root, 'TOI/G');
      expect(shownIds(root)[0]).toEqual(1);
    });
  });

  describe('a sorted column the position filter takes away', () => {
    const withWins = () =>
      draw([skater(1, 20)], {
        players: [player(1)],
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals', 'w']),
          utility: new Set<SkaterUtilityStatKey>(['gp']),
        },
      }).root;

    /** The heading drawn as the one the rows are sorted by, and its arrow. */
    const sortedBy = (root: HTMLElement) => {
      const heading = root.querySelector('thead th.sorted')!;
      return {
        column: heading.classList.contains('summary-pts-col')
          ? 'summary'
          : heading.querySelector('.th-sort')?.textContent,
        arrow: heading.querySelector('app-icon')?.getAttribute('data-name'),
      };
    };

    it('falls back to the ranking rather than an order nothing explains', () => {
      const root = withWins();

      sortBy(root, 'Wins');
      choose(root, 'app-position-filter select', 'SKATER');

      expect(sortedBy(root)).toEqual({
        column: 'summary',
        arrow: sortIndicatorFor('summary', 'summary', 'desc'),
      });
    });

    it('leaves a sorted column the filter still shows', () => {
      const root = withWins();

      sortBy(root, 'Goals');
      choose(root, 'app-position-filter select', 'SKATER');

      expect(sortedBy(root).column).toEqual('Goals');
    });
  });

  describe('stats the player cannot have', () => {
    const withColumns = (scoring: ScoringStatKey[], positions: SkaterPosition[], games = 20) =>
      draw([skater(1, games)], {
        players: [player(1, positions)],
        activeColumns: {
          scoring: new Set(scoring),
          utility: new Set<SkaterUtilityStatKey>(['gp']),
        },
      }).root;

    const cellTexts = (root: HTMLElement) =>
      all(root, 'tbody tr td').map((cell) => cell.textContent.trim());

    it("shows a dash for a skater's goalie stats rather than a measured zero", () => {
      const root = withColumns(['goals', 'svPct'], ['C']);

      // The split fills every key so the ranking engine gets a complete line; a zero here
      // would claim this skater faced shots and stopped none of them.
      expect(cellTexts(root)).toContain('—');
      expect(all(root, 'tbody .stat-placeholder')).toHaveLength(1);
    });

    it('shows a dash for a forward on defencemen points', () => {
      const root = withColumns(['defPoints'], ['C']);

      expect(all(root, 'tbody .stat-placeholder')).toHaveLength(1);
    });

    it('shows the number for a defenceman on the same column', () => {
      const root = withColumns(['defPoints'], ['D']);

      expect(all(root, 'tbody .stat-placeholder')).toHaveLength(0);
    });

    it('keeps a stat both positions are scored on', () => {
      const root = withColumns(['goals'], ['C']);

      expect(all(root, 'tbody .stat-placeholder')).toHaveLength(0);
    });

    it('shows a dash for a rate over no games, and the counts beside it as zeros', () => {
      const root = withColumns(['goals', 'shPct'], ['C'], 0);

      // A player yet to play in the range has no shooting percentage; 0.0 would read as one
      // who shot and missed everything. Their goals are a real zero and stay one.
      expect(all(root, 'tbody .stat-placeholder')).toHaveLength(1);
      expect(cellTexts(root)).toContain('—');
    });
  });

  describe('available players only', () => {
    const drawLeague = (
      hotPlayers: HotPlayer[],
      inputs: {
        availableFilter?: boolean;
        rosteredPlayerIds?: ReadonlySet<number> | null;
        onAvailableOnlyChange?: (on: boolean) => void;
      } = {},
    ) =>
      draw(hotPlayers, {
        syncedLeagueName: 'Hockey Heroes',
        availableFilter: inputs.availableFilter ?? true,
        rosteredPlayerIds: inputs.rosteredPlayerIds ?? null,
        onAvailableOnlyChange: inputs.onAvailableOnlyChange,
      });

    it('offers the switch only where the page says there is a league to ask', () => {
      const without = drawLeague([skater(1, 20)], { availableFilter: false });
      expect(without.root.querySelector('app-toggle-switch')).toBeNull();
      without.unmount();

      const offered = drawLeague([skater(1, 20)]);
      expect(offered.root.querySelector('app-toggle-switch')).not.toBeNull();
    });

    it('leaves the rostered players off the board and out of the count', () => {
      const { root } = drawLeague([skater(1, 20), skater(2, 20), skater(3, 20)], {
        rosteredPlayerIds: new Set([2]),
      });

      expect(shownIds(root)).toEqual([1, 3]);
      expect(matchingCount(root)).toEqual(2);
    });

    it('does not offer a rostered player in the search box either', () => {
      const { root } = drawLeague([skater(1, 20), skater(2, 20)], {
        rosteredPlayerIds: new Set([2]),
      });

      searchFor(root, 'Skater');

      expect(all(root, '[role="option"] .name').map((name) => name.textContent)).toEqual([
        'Skater 1',
      ]);
    });

    it('ranks an available player against the whole league, as every other filter does', () => {
      const board = [skater(1, 20, 30), skater(2, 20, 10), skater(3, 20, 5)];
      const everyone = drawLeague(board, { rosteredPlayerIds: null });
      const before = summaryOf(everyone.root, 3);
      everyone.unmount();

      const narrowed = drawLeague(board, { rosteredPlayerIds: new Set([1]) });

      expect(summaryOf(narrowed.root, 3)).toEqual(before);
    });

    it('flips the two-way switch value when toggled', () => {
      const onAvailableOnlyChange = vi.fn();
      const { root } = drawLeague([skater(1, 20)], { onAvailableOnlyChange });
      const toggle = () => root.querySelector<HTMLButtonElement>('button[role="switch"]')!;

      fireEvent.click(toggle());
      expect(onAvailableOnlyChange).toHaveBeenLastCalledWith(true);
      expect(toggle().getAttribute('aria-checked')).toEqual('true');

      fireEvent.click(toggle());
      expect(onAvailableOnlyChange).toHaveBeenLastCalledWith(false);
      expect(toggle().getAttribute('aria-checked')).toEqual('false');
    });
  });
});
