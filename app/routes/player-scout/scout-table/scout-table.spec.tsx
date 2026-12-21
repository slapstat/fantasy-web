import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Projection } from '../../../../src/app/models/projection.model';
import type { ScoringStatKey } from '../../../../src/app/models/stat-key.model';
import type { PageListing } from '../../../../src/app/player-scout/lineup-role';
import type { ScoutRow } from '../../../../src/app/player-scout/scout-ranking';
import type { ScoutPlayer } from '../../../../src/app/services/player-scout';
import { loadTooltips } from '../../../shared/tooltip/tooltip';
import { ScoutTable, type ScoutTableProps } from './scout-table';

// Angular's scout-table.spec.ts, case for case, on the same fixtures. Where Angular's reads a
// method of the component (`rankTip()`, `changeTip()`, `gainTip()`), this one reads what the
// heading says for a screen reader: the tooltip's description, which is that method's text.

function skater(playerId: number, goals: number, toi: number, games = 70): Projection {
  return {
    type: 'skater',
    playerId,
    stats: {
      scoring: { goals, assists: 20 } as never,
      utility: { gp: games, toiPerGame: toi },
    },
  };
}

interface RowOptions {
  readonly thenRank?: number | null;
  readonly thenToi?: number | null;
  readonly thenGoals?: number;
  readonly thenGames?: number;
  readonly delta?: number | null;
  readonly rising?: boolean;
  readonly owner?: ScoutPlayer['owner'];
  readonly availability?: ScoutPlayer['freeAgent']['availability'];
  readonly adjusted?: number | null;
  readonly positionRank?: string | null;
  readonly lineup?: PageListing | null;
  readonly injuryStatus?: string;
}

function row(playerId: number, name: string, rank: number, options: RowOptions = {}): ScoutRow {
  const line = skater(playerId, 15, 1380);
  const thenRank = options.thenRank ?? null;
  const then =
    options.thenToi === null || options.thenToi === undefined
      ? null
      : skater(playerId, options.thenGoals ?? 5, options.thenToi, options.thenGames ?? 70);
  const scout: ScoutPlayer = {
    freeAgent: {
      projection: line,
      playerId: String(playerId),
      name,
      teamAbbrev: 'SEA',
      positions: ['D'],
      availability: options.availability ?? 'FREE_AGENT',
      clubGames: 70,
      expectedGames: 70,
      projected: new Set(['goals', 'assists']),
    },
    nhlId: 8400000 + playerId,
    type: 'skater',
    owner: options.owner ?? null,
    then,
    thenProjected: new Set(then ? ['goals', 'assists'] : []),
    lineup: options.lineup ?? null,
    injuryStatus: options.injuryStatus,
  };
  return {
    scout,
    player: scout.freeAgent,
    line,
    score: 85,
    rank,
    games: 70,
    then,
    thenScore: then ? 85 - (options.delta ?? 0) : null,
    thenRank,
    delta: then ? (options.delta ?? 0) : null,
    rise: thenRank === null ? null : thenRank - rank,
    rising: options.rising ?? false,
    adjusted: options.adjusted ?? null,
    positionRank: options.positionRank ?? null,
  };
}

/** A goalie's row: no ice time, now or then. */
function goalieRow(playerId: number, rank: number): ScoutRow {
  const line: Projection = {
    type: 'goalie',
    playerId,
    stats: { scoring: { w: 20 } as never, utility: { gp: 40 } },
  };
  const skaterRow = row(playerId, 'Joey Daccord', rank);
  return {
    ...skaterRow,
    scout: {
      ...skaterRow.scout,
      type: 'goalie',
      freeAgent: {
        ...skaterRow.player,
        projection: line,
        positions: ['G'],
        projected: new Set(['w']),
      },
    },
    player: { ...skaterRow.player, projection: line, positions: ['G'], projected: new Set(['w']) },
    line,
    then: null,
  };
}

const all = <E extends Element = HTMLElement>(root: ParentNode, selector: string): E[] => [
  ...root.querySelectorAll<E>(selector),
];

const one = <E extends Element = HTMLElement>(root: ParentNode, selector: string): E => {
  const found = root.querySelector<E>(selector);
  if (!found) {
    throw new Error(`Nothing matches ${selector}`);
  }
  return found;
};

/** An element's text as ngMocks.formatText writes it: white space run together, ends trimmed. */
const text = (element: Element | null | undefined): string =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** What an element's tooltip says for a screen reader: its description, or null for none. */
const tip = (element: Element): string | null => {
  const id = element.getAttribute('aria-describedby');
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
};

/** The heading button whose label this is. */
const heading = (root: ParentNode, label: string): HTMLButtonElement =>
  all<HTMLButtonElement>(root, 'th button.sort').find((button) => text(button) === label)!;

/** Presses the heading whose label this is. */
async function press(root: ParentNode, label: string): Promise<void> {
  await userEvent.click(heading(root, label));
}

/** The icon a heading's arrow draws, by Angular's name for it. */
const iconName = (icon: Element): string | null =>
  /lucide-(arrow-(?:up|down))\b/.exec(
    icon.querySelector('svg')?.getAttribute('class') ?? '',
  )?.[1] ?? null;

describe('ScoutTable', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  type Extra = Partial<Omit<ScoutTableProps, 'rows'>>;

  /** The table as Angular's spec renders it: points, goals and assists, compared with 7 Oct. */
  function draw(rows: ScoutRow[], extra: Extra = {}) {
    const view = render(
      <ScoutTable
        rows={rows}
        scoringType="points"
        categories={['goals', 'assists'] as ScoringStatKey[]}
        sinceLabel="vs 7 Oct"
        {...extra}
      />,
    );
    return view.container;
  }

  /** The table with only the props given, as Angular's spec renders it with `MockRender`. */
  function drawBare(props: ScoutTableProps) {
    return render(<ScoutTable {...props} />).container;
  }

  const risen = () =>
    row(1, 'Brandon Montour', 1, { thenRank: 140, thenToi: 1050, delta: 32.5, rising: true });

  it("opens on today's projection alone: no change under any figure, no tag, no change to sort by", () => {
    const root = draw([risen()]);

    expect(all(root, '.delta')).toHaveLength(0);
    expect(all(root, '.scout-table--lens-change')).toHaveLength(0);
    expect(all(root, '.scout-tag')).toHaveLength(0);
    expect(text(one(root, 'td.rank-col'))).toBe('1');
    expect(text(one(root, 'td.score-col'))).toBe('85.0');
  });

  // React's own: Angular's template writes each heading with a space at either end, which moved
  // the headings a fraction of a pixel in the parity screenshots where React's had none.
  it("writes each heading's words as Angular's template does, a space at either end", () => {
    const root = draw([risen()]);

    const words = all(root, 'thead th button.sort').map((button) =>
      [...button.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join(''),
    );
    expect(words).toEqual([' # ', ' Player ', ' Points ', ' GP ', ' TOI ', ' G ', ' A ']);
  });

  it('tags each player with where the lineup page lists him today', () => {
    const root = draw([
      row(1, 'Brandon Montour', 1, {
        lineup: { line: 'd2', powerPlayUnit: 1, penaltyKillUnit: 2 },
      }),
      row(2, 'Vince Dunn', 2),
    ]);

    const tags = all(root, '.scout-tag--lineup');
    expect(tags.map(text)).toEqual(['D2 · PP1 · PK2']);
  });

  it('tags an injured player with his status, in red when it keeps him out, and a healthy one with none', () => {
    const root = draw([
      row(1, 'Dylan Guenther', 1, { injuryStatus: 'IR' }),
      row(2, 'Nick Schmaltz', 2, { injuryStatus: 'DAY_TO_DAY' }),
      row(3, 'Logan Cooley', 3, { injuryStatus: 'INJURY_RESERVE' }),
      row(4, 'Vince Dunn', 4),
    ]);

    const tags = all(root, '.scout-tag--injury');
    expect(tags.map(text)).toEqual(['IR', 'DTD', 'IR']);
    expect(tags.map((tag) => tag.classList.contains('scout-tag--injury-out'))).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('shows no adjusted column while the list is ranked by the score', () => {
    const root = draw([risen()]);

    expect(all(root, '.adjusted-col')).toHaveLength(0);
  });

  it('ranked position-adjusted, writes his score over replacement after the score, with his position rank under it, and sorts by it', async () => {
    const onSortBy = vi.fn();
    const root = draw(
      [
        row(1, 'Brandon Montour', 1, { adjusted: 42.25, positionRank: 'D3' }),
        row(2, 'Vince Dunn', 2, { adjusted: 0, positionRank: 'D30' }),
      ],
      { adjusted: true, onSortBy },
    );

    const [first, second] = all(root, 'td.adjusted-col');
    expect(text(one(first, '.figure-now'))).toBe('+42.3');
    expect(text(one(first, '.delta'))).toBe('D3');
    // The replacement player himself reads nought, not a blank.
    expect(text(one(second, '.figure-now'))).toBe('0.0');
    expect(tip(heading(root, '#'))).toBe('Position-adjusted rank among every player in the league');
    await press(root, 'Adjusted');
    expect(onSortBy).toHaveBeenCalledWith('adjusted');
  });

  it('with a comparison on, tags the riser and writes the places gained under his rank and the change under his score', () => {
    const root = draw([risen()], { compare: true });

    expect(text(root)).toContain('Rising');
    const rank = one(root, 'td.rank-col');
    expect(text(one(rank, '.figure-now'))).toBe('1');
    expect(text(one(rank, '.delta'))).toBe('+139');
    expect(one(rank, '.delta').classList).toContain('delta--up');
    expect(text(root)).not.toContain('was 140');
    const score = one(root, 'td.score-col');
    expect(text(one(score, '.score'))).toBe('85.0');
    expect(text(one(score, '.delta'))).toBe('+32.5');
    // One heading row: nothing above it, and the day it compares with is in the controls' words.
    expect(all(root, 'thead tr')).toHaveLength(1);
    const changing = draw([risen()], { compare: true, lens: 'change' });
    expect(tip(heading(changing, 'Points'))).toBe('Sort by the change in Points vs 7 Oct');
  });

  it("writes each figure with its change underneath, in the stat's own precision and sense", () => {
    const root = draw(
      [row(1, 'Brandon Montour', 1, { thenRank: 3, thenToi: 1050, thenGoals: 5, thenGames: 74 })],
      { compare: true },
    );

    const toi = one(root, 'td.toi-col');
    expect(text(one(toi, '.figure-now'))).toBe('23:00');
    expect(text(one(toi, '.delta'))).toBe('+5:30');
    const goals = all(root, 'td.stat-col')[0];
    expect(text(one(goals, '.figure-now'))).toBe('15.0');
    expect(text(one(goals, '.delta'))).toBe('+10.0');
    // Four games fewer than the day's line expected: down, and said so.
    const games = all(root, 'td.num').find((cell) => text(cell).startsWith('70'));
    expect(games && text(one(games, '.delta'))).toBe('-4');
  });

  it('greys a change too small to mean anything, and writes a figure that stood still as "0"', () => {
    const root = draw([row(1, 'Steady Eddie', 1, { thenRank: 1, thenToi: 1370, thenGoals: 15 })], {
      compare: true,
    });

    const toi = one(root, 'td.toi-col .delta');
    expect(text(toi)).toBe('+0:10');
    expect(toi.classList).toContain('delta--flat');

    // The rank, the score and each category stood still: a bare nought in the flat tone, no sign
    // and no decimals, so a blank is left to mean "no line to compare with" and nothing else.
    for (const column of ['td.rank-col', 'td.score-col', 'td.stat-col']) {
      const delta = one(root, `${column} .delta`);
      expect(text(delta)).toBe('0');
      expect(delta.classList).toContain('delta--flat');
    }
    const games = all(root, 'td.num').find((cell) => text(cell).startsWith('70'));
    expect(games && text(one(games, '.delta'))).toBe('0');
  });

  it('writes no change at all where there is no line to compare with', () => {
    // His goals and assists are projected today but were not on the chosen day, so those cells
    // have nothing to measure: they stay blank, where a figure that was measured reads "0".
    const noLine = row(1, 'Steady Eddie', 1, { thenRank: 1, thenToi: 1370, thenGoals: 15 });
    const root = draw(
      [{ ...noLine, scout: { ...noLine.scout, thenProjected: new Set<ScoringStatKey>() } }],
      { compare: true },
    );

    expect(all(root, 'td.stat-col .delta')).toHaveLength(0);
    expect(text(one(root, 'td.rank-col .delta'))).toBe('0');
  });

  it('marks a player the model had no line for on the day as new, with no change', () => {
    const root = draw([row(2, 'Ivan Demidov', 3)], { compare: true });

    expect(text(root)).toContain('New');
    expect(all(root, '.delta')).toHaveLength(0);
  });

  it('writes a fall as a fall, without a tag', () => {
    const root = draw([row(3, 'Steady Eddie', 30, { thenRank: 26, thenToi: 1380, delta: -3 })], {
      compare: true,
    });

    expect(text(one(root, 'td.rank-col .delta'))).toBe('-4');
    expect(text(root)).not.toContain('Rising');
    expect(one(root, 'td.score-col .delta').classList).toContain('delta--down');
  });

  it('lists a goalie among the skaters with his ice time cell empty, and heads none over goalies alone', () => {
    const root = draw([row(1, 'Brandon Montour', 1), goalieRow(2, 2)]);
    const toi = all(root, 'td.toi-col');
    expect(toi).toHaveLength(2);
    expect(text(toi[1])).toBe('');

    const goalies = draw([goalieRow(2, 2)]);
    expect(all(goalies, 'th.toi-col')).toHaveLength(0);
  });

  const skaterOnly = () => [row(1, 'Brandon Montour', 1)];
  const goalieCategories: ScoringStatKey[] = ['goals', 'assists', 'w'];
  const headings = (root: ParentNode) => all(root, 'th button.sort').map(text);

  it('draws no goalie column over skaters alone when given no wider list', () => {
    expect(headings(draw(skaterOnly(), { categories: goalieCategories }))).not.toContain('W');
  });

  it('draws its columns for the players listed, not the page: a goalie off the page keeps his', () => {
    const root = draw(skaterOnly(), {
      categories: goalieCategories,
      listed: [...skaterOnly(), goalieRow(2, 2)],
    });
    expect(headings(root)).toContain('W');
  });

  it('keeps the ice time column over a page of goalies from a list with skaters', () => {
    const root = draw([goalieRow(2, 2)], { listed: [...skaterOnly(), goalieRow(2, 2)] });
    expect(all(root, 'th.toi-col')).toHaveLength(1);
  });

  it('says who holds each player when asked to', () => {
    const root = draw(
      [
        row(1, 'Brandon Montour', 1),
        row(2, 'Cale Makar', 2, { owner: { teamName: 'Slapshots', mine: true } }),
        row(3, 'Nathan MacKinnon', 3, { owner: { teamName: 'Someone Else', mine: false } }),
      ],
      { showOwner: true },
    );

    const tags = all(root, '.scout-tag').map(text);
    // A free agent wears no tag: the taken rows' names and tone already set him apart.
    expect(tags).toEqual(['Your team: Slapshots', 'Someone Else']);
    const mine = all(root, '.scout-tag--mine');
    expect(mine).toHaveLength(1);
    expect(text(mine[0])).toBe('Your team: Slapshots');
    // Another team's name is plain text, not a chip: context, not a thing to find.
    const held = all(root, '.scout-tag--held');
    expect(held).toHaveLength(1);
    expect(text(held[0])).toBe('Someone Else');
  });

  it('marks a waivers player as such, with or without the owners shown', () => {
    const rows = [
      row(1, 'Brandon Montour', 1),
      row(2, 'Jake Walman', 2, { availability: 'WAIVERS' }),
    ];

    const plain = draw(rows);
    expect(all(plain, '.scout-tag').map(text)).toEqual(['Waivers']);

    const withOwners = draw(rows, { showOwner: true });
    expect(all(withOwners, '.scout-tag').map(text)).toEqual(['Waivers']);
    expect(all(withOwners, '.scout-tag--waivers')).toHaveLength(1);
  });

  it("dims another team's player only on a list with someone to pick up", () => {
    const taken = { teamName: 'Someone Else', mine: false };
    const mixed = draw(
      [
        row(1, 'Brandon Montour', 1),
        row(2, 'Cale Makar', 2, { owner: { teamName: 'Slapshots', mine: true } }),
        row(3, 'Nathan MacKinnon', 3, { owner: taken }),
      ],
      { showOwner: true },
    );
    const dimmed = (root: ParentNode) =>
      all(root, 'tr.player-row').map((tr) => tr.classList.contains('player-row--held'));
    expect(dimmed(mixed)).toEqual([false, false, true]);

    const takenOnly = draw(
      [row(1, 'Brandon Montour', 1, { owner: taken }), row(2, 'Cale Makar', 2, { owner: taken })],
      { showOwner: true },
    );
    expect(dimmed(takenOnly)).toEqual([false, false]);
  });

  it("heads a column for each of the league's categories", () => {
    const root = draw([row(1, 'Brandon Montour', 1)]);

    expect(all(root, 'th.stat-col').map(text)).toEqual(['G', 'A']);
  });

  it('sorts by the rank from the # heading, and marks it while sorted', async () => {
    const onSortBy = vi.fn();
    const root = drawBare({
      rows: [risen()],
      scoringType: 'points',
      categories: ['goals', 'assists'],
      sinceLabel: 'vs 7 Oct',
      sort: { key: 'rank', descending: false },
      onSortBy,
    });
    await press(root, '#');

    expect(onSortBy.mock.calls).toEqual([['rank']]);
    expect(one(root, 'th.rank-col').getAttribute('aria-sort')).toBe('ascending');
  });

  it('with a comparison on the figures, sorts each heading by its figure, the rank by its rank', async () => {
    const onSortBy = vi.fn();
    const root = drawBare({
      rows: [row(1, 'Brandon Montour', 1, { thenRank: 3, thenToi: 1050 })],
      scoringType: 'points',
      categories: ['goals', 'assists'],
      compare: true,
      lens: 'value',
      sinceLabel: 'vs 7 Oct',
      onSortBy,
    });
    await press(root, '#');
    await press(root, 'Points');
    await press(root, 'GP');
    await press(root, 'TOI');
    await press(root, 'G');

    expect(onSortBy.mock.calls).toEqual([['rank'], ['score'], ['games'], ['toi'], ['goals']]);
    // Today's figure is the line to read: the table draws nothing the change lens draws.
    expect(all(root, '.scout-table--lens-change')).toHaveLength(0);
  });

  it("through the change lens, sorts each heading, the rank's too, by the figure's change, one control a heading", async () => {
    const onSortBy = vi.fn();
    const root = drawBare({
      rows: [row(1, 'Brandon Montour', 1, { thenRank: 3, thenToi: 1050 })],
      scoringType: 'points',
      categories: ['goals', 'assists'],
      compare: true,
      lens: 'change',
      sinceLabel: 'vs 7 Oct',
      onSortBy,
    });
    await press(root, '#');
    await press(root, 'Points');
    await press(root, 'GP');
    await press(root, 'TOI');
    await press(root, 'G');

    expect(onSortBy.mock.calls).toEqual([
      ['rise'],
      ['delta'],
      ['change:games'],
      ['change:toi'],
      ['change:goals'],
    ]);
    for (const th of all(root, 'thead th.num')) {
      expect(all(th, 'button')).toHaveLength(1);
    }
    expect(all(root, '.scout-table--lens-change')).toHaveLength(1);
  });

  it('without a comparison, a change lens left on sorts by the figures', async () => {
    const onSortBy = vi.fn();
    const root = drawBare({
      rows: [row(1, 'Brandon Montour', 1)],
      scoringType: 'points',
      categories: ['goals', 'assists'],
      lens: 'change',
      onSortBy,
    });
    await press(root, 'G');

    expect(onSortBy.mock.calls).toEqual([['goals']]);
    expect(all(root, '.scout-table--lens-change')).toHaveLength(0);
  });

  it('marks a column sorted by its change as sorted, the arrow beside its name and on no other', () => {
    const root = drawBare({
      rows: [row(1, 'Brandon Montour', 1, { thenRank: 3, thenToi: 1050 })],
      scoringType: 'points',
      categories: ['goals', 'assists'],
      compare: true,
      lens: 'change',
      sort: { key: 'change:goals', descending: true },
    });

    const sorted = all(root, 'th[aria-sort]');
    expect(sorted).toHaveLength(1);
    expect(text(sorted[0])).toBe('G');
    expect(sorted[0].getAttribute('aria-sort')).toBe('descending');
    const icons = all(root, 'thead app-icon');
    expect(icons).toHaveLength(1);
    expect(iconName(icons[0])).toBe('arrow-down');
  });

  it('marks the column the list is sorted by, and which way', () => {
    const root = drawBare({
      rows: [row(1, 'Brandon Montour', 1)],
      scoringType: 'points',
      categories: ['goals', 'assists'],
      sort: { key: 'assists', descending: false },
    });

    const sorted = all(root, 'th[aria-sort]');
    expect(sorted).toHaveLength(1);
    expect(text(sorted[0])).toBe('A');
    expect(sorted[0].getAttribute('aria-sort')).toBe('ascending');
  });

  it('has no lineup column without gains', () => {
    const none = draw([row(1, 'Brandon Montour', 1)]);
    expect(all(none, '.gain-col, .player-gains')).toHaveLength(0);
  });

  it('heads the lineup column on one line before a drop is chosen, and sets no projection against one', () => {
    const root = draw([row(1, 'Brandon Montour', 1)], {
      gains: new Map<string, number | null>([['1', 41.2]]),
    });

    const gainHeading = one(root, 'th.gain-col');
    expect(text(gainHeading)).toBe('Lineup gain');
    expect(gainHeading.classList).toContain('stat-col--start');
    expect(text(one(root, 'td.gain-col'))).toBe('+41.2');
    expect(all(root, '.delta--note')).toHaveLength(0);
    expect(all(root, '.player-gain').map(text)).toEqual(['Lineup gain +41.2']);
  });

  it('heads a sortable gain column by the drop, each gain inked by its sign, the three biggest washed in green and a pickup it could not price as a question', async () => {
    const onSortBy = vi.fn();
    const root = drawBare({
      rows: [
        row(1, 'Brandon Montour', 1),
        row(2, 'Ryan Graves', 2),
        row(3, 'Nobody', 3),
        row(4, 'Pavel Zacha', 4),
        row(5, 'Conor Garland', 5),
        row(6, 'Cale Makar', 6, { owner: { teamName: 'Slapshots', mine: true } }),
        row(7, 'Steady Eddie', 7),
      ],
      scoringType: 'points',
      categories: ['goals', 'assists'],
      gains: new Map<string, number | null>([
        ['1', 25],
        ['2', -4.25],
        ['3', null],
        ['4', 80],
        ['5', 70],
        ['7', 0.04],
      ]),
      dropName: 'Hughes',
      onSortBy,
    });

    // One line: the drop is named by the drop chip above the list, not again under the heading.
    expect(text(one(root, 'th.gain-col'))).toBe('Lineup gain');
    expect(all(root, 'thead th button + *')).toHaveLength(0);
    expect(all(root, 'td[tabindex]')).toHaveLength(0);
    const cells = all(root, 'td.gain-col');
    expect(cells.map(text)).toEqual(['+25.0', '-4.3', '?', '+80.0', '+70.0', '', '0.0']);
    expect(cells.map((cell) => cell.classList.contains('gain-col--top'))).toEqual([
      true,
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
    const tone = (cell: HTMLElement) =>
      cell.querySelector('.gain')?.className.match(/gain--\w+/)?.[0] ?? null;
    expect(cells.map(tone)).toEqual([
      'gain--up',
      'gain--down',
      null,
      'gain--up',
      'gain--up',
      null,
      'gain--flat',
    ]);
    // The phone's line in the player cell says the same, for every pickup.
    const lines = all(root, '.player-gain');
    expect(lines.map(text)).toEqual([
      'Lineup gain +25.0',
      'Lineup gain -4.3',
      'Lineup gain ?',
      'Lineup gain +80.0',
      'Lineup gain +70.0',
      'Lineup gain 0.0',
    ]);
    expect(lines[3].classList).toContain('player-gain--top');

    await press(root, 'Lineup gain');
    expect(onSortBy.mock.calls).toEqual([['gain']]);
  });

  it("notes each pickup's projection less the drop's under the lineup's gain, in no column of its own", () => {
    const root = draw(
      [
        row(1, 'Brandon Montour', 1),
        row(6, 'Cale Makar', 6, { owner: { teamName: 'Slapshots', mine: true } }),
      ],
      {
        gains: new Map<string, number | null>([['1', 12.5]]),
        dropName: 'Hughes',
        dropScore: 60,
      },
    );

    expect(all(root, 'thead th.gain-col')).toHaveLength(1);
    // Every row's 85 less his 60 as a grey note under the lineup's figure, and nothing for a
    // player already taken.
    const cells = all(root, 'td.gain-col');
    expect(cells.map(text)).toEqual(['+12.5+25.0 all games', '']);
    expect(one(cells[0], '.figure-now').className).toContain('gain--up');
    expect(text(one(cells[0], '.delta--note'))).toBe('+25.0 all games');
    // The phone's line carries both, the lineup's first.
    expect(all(root, '.player-gain').map(text)).toEqual(['Lineup gain +12.5', '+25.0 all games']);
  });

  it("prices another team's player as a trade: the user's gain, and the other side's grey under it", () => {
    const rivals = { teamName: 'Rivals', mine: false };
    const rows = [
      row(1, 'Brandon Montour', 1),
      row(2, 'Nikolaj Ehlers', 2, { owner: rivals }),
      row(3, 'Kyle Connor', 3, { owner: rivals }),
      row(6, 'Cale Makar', 6, { owner: { teamName: 'Slapshots', mine: true } }),
    ];
    const root = draw(rows, {
      gains: new Map<string, number | null>([
        ['1', 12.5],
        ['2', 8.2],
        ['3', 20],
      ]),
      theirGains: new Map<string, number | null>([
        ['2', 3.1],
        ['3', null],
      ]),
      trading: true,
      showOwner: true,
      dropName: 'Bratt',
      dropScore: 60,
    });

    const cells = all(root, 'td.gain-col');
    // The pickup keeps its projection note; a trade says what the other team gains instead, a
    // side the page could not price as a question; the user's own player has no figure.
    expect(cells.map(text)).toEqual(['+12.5+25.0 all games', '+8.2Them +3.1', '+20.0Them ?', '']);
    // Their side is grey whichever way it points: green there would read as good for the user.
    expect(one(cells[1], '.delta--note').className).not.toContain('gain--');
    expect(all(root, '.player-gain').map(text)).toEqual([
      'Lineup gain +12.5',
      '+25.0 all games',
      'Lineup gain +8.2',
      'Them +3.1',
      'Lineup gain +20.0',
      'Them ?',
    ]);
  });

  it('prices no trade without the switch, whatever gains it is handed', () => {
    const root = draw(
      [row(2, 'Nikolaj Ehlers', 2, { owner: { teamName: 'Rivals', mine: false } })],
      {
        gains: new Map<string, number | null>([['2', 8.2]]),
        dropName: 'Bratt',
        dropScore: 60,
      },
    );

    expect(text(one(root, 'td.gain-col'))).toBe('');
    expect(all(root, '.player-gain')).toHaveLength(0);
  });

  it("keeps the heading one line beside the comparison, in a category league's own unit, and notes no projection gain for a drop without a projection", () => {
    const compared = draw([risen()], {
      compare: true,
      gains: new Map<string, number | null>([['1', 1.5]]),
      dropName: 'Hughes',
      dropScore: 84.995,
    });
    expect(all(compared, 'thead tr')).toHaveLength(1);
    expect(text(one(compared, 'th.gain-col'))).toBe('Lineup gain');
    expect(text(one(compared, 'td.gain-col .delta--note'))).toBe('0.0 all games');

    const categories = drawBare({
      rows: [row(1, 'Brandon Montour', 1)],
      scoringType: 'category',
      categories: ['goals', 'assists'],
      gains: new Map<string, number | null>([['1', 1.5]]),
      dropName: 'Hughes',
      dropScore: null,
    });
    expect(all(categories, '.delta--note')).toHaveLength(0);
    expect(all(categories, '.player-gain').map(text)).toEqual(['Lineup gain +1.50']);
  });

  it('says an open lineup spot counts at a streamer, under the same heading, once streaming spots are held', () => {
    const gainTip = (streaming: boolean) =>
      tip(
        heading(
          draw([row(1, 'Brandon Montour', 1)], {
            gains: new Map<string, number | null>([['1', 12.5]]),
            dropName: 'Hughes',
            streaming,
          }),
          'Lineup gain',
        ),
      );

    expect(gainTip(false)).not.toContain('streamer');
    expect(gainTip(true)).toContain(', an open lineup spot at what a streamer would score');
  });

  // React's own: what Angular's inputs default to, and what its `track` keeps.

  it("compares with the preseason line when the page names no day, Angular's default", () => {
    const root = drawBare({
      rows: [row(1, 'Brandon Montour', 1, { thenRank: 3, thenToi: 1050 })],
      scoringType: 'points',
      categories: ['goals', 'assists'],
      compare: true,
      lens: 'change',
    });

    expect(tip(heading(root, 'G'))).toBe('Sort by the change in Goals vs preseason');
    expect(tip(heading(root, '#'))).toBe('Sort by places gained vs preseason');
  });

  it("keeps each player's row through a new order, as Angular's track by player keeps it", () => {
    const first = row(1, 'Brandon Montour', 1);
    const second = row(2, 'Vince Dunn', 2);
    const props: ScoutTableProps = {
      rows: [first, second],
      scoringType: 'points',
      categories: ['goals', 'assists'],
    };
    const view = render(<ScoutTable {...props} />);
    const [montour, dunn] = all(view.container, 'tr.player-row');

    view.rerender(<ScoutTable {...props} rows={[second, first]} />);

    expect(all(view.container, 'tr.player-row')).toEqual([dunn, montour]);
    expect(all(view.container, 'tbody .player-name').map(text)).toEqual([
      'Vince Dunn',
      'Brandon Montour',
    ]);
  });
});
