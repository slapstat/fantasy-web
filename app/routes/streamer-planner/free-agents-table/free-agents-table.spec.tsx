import { fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  GOALIE_SCORING_STAT_KEYS,
  type ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
} from '../../../../src/app/models/stat-key.model';
import type { RankedFreeAgent } from '../../../../src/app/streamer-planner/planner-free-agents';
import { loadTooltips } from '../../../shared/tooltip/tooltip';
import { FreeAgentsTable, type FreeAgentsTableProps } from './free-agents-table';

// Angular's free-agents-table.spec.ts, case for case, and one more for the host element the page
// scrolls to. Where Angular's calls a method of the component (`score`, `toi`, `dropGamesTip`,
// `scoreTip`) or reads a computed, this one reads the same answer off the drawn table: the cell,
// the heading, the mark's label or the heading's description.

function scoringLine<K extends string>(keys: readonly K[], set: Record<string, number>) {
  return keys.reduce(
    (line, key) => ({ ...line, [key]: set[key] ?? 0 }),
    {} as Record<K, number>,
  ) as never;
}

const SKATER_STATS = {
  goals: 2.1,
  assists: 3,
  sog: 11.2,
  pim: 1.5,
  ppp: 0.8,
  blocks: 2,
  hits: 6.4,
};
const GOALIE_STATS = { w: 1.4, sv: 57.4, svPct: 0.908, gaa: 2.61 };

const SKATER_PLAYER: RankedFreeAgent['player'] = {
  playerId: '1',
  name: 'Top Scorer',
  teamAbbrev: 'EDM',
  positions: ['C', 'LW'],
  availability: 'FREE_AGENT',
  clubGames: 4,
  expectedGames: 3.75,
  projected: new Set(Object.keys(SKATER_STATS)),
  projection: {
    type: 'skater',
    playerId: 1,
    stats: {
      scoring: scoringLine(SKATER_SCORING_STAT_KEYS, SKATER_STATS),
      utility: { gp: 3.75, toiPerGame: 1052 },
    },
  },
};

const SKATER: RankedFreeAgent = {
  rank: 1,
  score: 11.25,
  games: 3.75,
  player: SKATER_PLAYER,
  line: SKATER_PLAYER.projection,
};

const GOALIE_PLAYER: RankedFreeAgent['player'] = {
  playerId: '2',
  name: 'Waiver Goalie',
  teamAbbrev: 'TB',
  positions: ['G'],
  availability: 'WAIVERS',
  clubGames: 3,
  expectedGames: 2,
  projected: new Set(Object.keys(GOALIE_STATS)),
  projection: {
    type: 'goalie',
    playerId: 2,
    stats: {
      scoring: scoringLine(GOALIE_SCORING_STAT_KEYS, GOALIE_STATS),
      utility: { gp: 2 },
    },
  },
};

const GOALIE: RankedFreeAgent = {
  rank: 3,
  score: 4,
  games: 2,
  player: GOALIE_PLAYER,
  line: GOALIE_PLAYER.projection,
};

const SECOND_SKATER: RankedFreeAgent = {
  ...SKATER,
  rank: 2,
  score: 6,
  player: { ...SKATER_PLAYER, playerId: '4', name: 'Second Line', teamAbbrev: 'TB' },
};

/** Two skaters; the goalie joins them where a test says so. */
const ROWS: RankedFreeAgent[] = [SKATER, SECOND_SKATER];

/** A Yahoo categories league: seven for skaters, three for goalies, in the league's order. */
const CATEGORIES: ScoringStatKey[] = [
  'goals',
  'assists',
  'sog',
  'pim',
  'ppp',
  'blocks',
  'hits',
  'w',
  'gaa',
  'svPct',
];

const all = (root: ParentNode, selector: string): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(selector),
];

/**
 * An element's text as `ngMocks.formatText` gives Angular's: each run of text trimmed, and the
 * runs joined by one space, where Angular's template kept a space between them.
 */
function words(element: Element | null | undefined): string {
  if (!element) {
    return '';
  }
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const runs: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const run = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (run) {
      runs.push(run);
    }
  }
  return runs.join(' ');
}

/** What a tooltip trigger is described by for a screen reader: the tip's text. */
function description(trigger: Element | null | undefined): string | null {
  const id = trigger?.getAttribute('aria-describedby');
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

/** The table drawn with what the page would hand it. */
function drawWith(props: FreeAgentsTableProps) {
  return render(<FreeAgentsTable {...props} />).container;
}

function draw(
  scoringType: 'points' | 'category' = 'points',
  categories: ScoringStatKey[] = CATEGORIES,
  rows: RankedFreeAgent[] = ROWS,
  top = 0,
  listed?: RankedFreeAgent[],
) {
  return drawWith({ rows, listed, scoringType, categories, top });
}

function headings(root: HTMLElement): string[] {
  return all(root, 'thead .stat-col').map((cell) => words(cell));
}

/** Each player's stat cells: a cell a column. */
function cells(root: HTMLElement): string[][] {
  return all(root, 'tbody tr').map((row) => all(row, 'td.stat-col').map((cell) => words(cell)));
}

/** The heading over the score: "Points" or "Z-Score". */
const scoreButton = (root: HTMLElement) => all(root, 'thead button.sort')[1];

describe('FreeAgentsTable', () => {
  // The headings carry tooltips, whose code arrives with the first one drawn.
  beforeAll(async () => {
    await loadTooltips();
  });

  it('writes the players as one list in the order given, each with the rank he was given', () => {
    const root = draw();
    const rows = all(root, 'tbody tr.player-row');

    expect(rows.map((row) => words(row.querySelector('.rank-col')))).toEqual(['1', '2']);
    expect(words(rows[0])).toContain('Top Scorer');
    expect(words(rows[1])).toContain('Second Line');
  });

  /** Each row's medal, by its rank badge's class; null for a row that wears none. */
  function medals(root: HTMLElement): (string | null)[] {
    return all(root, 'tbody tr.player-row').map((row) => {
      const badge = row.querySelector('.rank')!;
      const medal = [...badge.classList].find((name) => name.startsWith('rank--'));
      return medal ? medal.slice('rank--'.length) : null;
    });
  }

  it('sets off as many places as the page asks for, and none unasked', () => {
    expect(medals(draw())).toEqual([null, null]);

    const root = draw('points', CATEGORIES, [SKATER, SECOND_SKATER, GOALIE], 2);
    expect(medals(root)).toEqual(['gold', 'silver', null]);
    expect(
      all(root, 'tbody tr.player-row').map((row) => row.classList.contains('player-row--top')),
    ).toEqual([true, true, false]);
    // Said, not only drawn: the badge is colour and shape alone.
    expect(all(root, 'tbody .rank-col .sr-only')).toHaveLength(2);
  });

  it('gives the medal for the rank shown, not for the row, in a list narrowed to some positions', () => {
    // Second, fourth and sixth of everyone: only the second is one of the best three.
    const at = (rank: number, playerId: string): RankedFreeAgent => ({
      ...SKATER,
      rank,
      player: { ...SKATER_PLAYER, playerId },
    });
    const root = draw('points', CATEGORIES, [at(2, '10'), at(4, '11'), at(6, '12')], 3);

    expect(medals(root)).toEqual(['silver', null, null]);
    expect(all(root, 'tbody .rank-col .sr-only')).toHaveLength(1);
  });

  it('writes the rate a game under the score, in the same cell rather than a column', () => {
    const root = draw();

    const rates = all(root, 'tbody td.score .per-game');
    expect(rates.map((cell) => words(cell))).toEqual(['3.0/G', '1.6/G']);
    expect(all(root, 'td.rate-col')).toHaveLength(0);
  });

  it("writes the score the way the league's scoring is written, with the rate a game", () => {
    const points = draw();
    expect(words(scoreButton(points))).toBe('Points');
    expect(words(points.querySelector('tbody td.score .figure'))).toBe('11.3');
    expect(words(points.querySelector('tbody td.score .per-game'))).toBe('3.0/G');

    const category = draw('category');
    expect(words(scoreButton(category))).toBe('Z-Score');
    expect(words(category.querySelector('tbody td.score .figure'))).toBe('11.25');
  });

  it('gives a skater his ice time and his games, and a goalie a dash for ice time', () => {
    const root = draw('points', CATEGORIES, [SKATER, GOALIE]);

    expect(all(root, 'tbody td.toi-col').map((cell) => words(cell))).toEqual(['17:32', '—']);
    // The games column, beside the score.
    expect(words(root.querySelector('tbody td.score + td'))).toBe('4');
  });

  it('heads a column with each skater category the league scores, named once', () => {
    const root = draw();

    expect(headings(root)).toEqual(['G', 'A', 'SOG', 'PIM', 'PPP', 'BLK', 'HIT']);
    expect(cells(root)[0]).toEqual(['2.1', '3.0', '11.2', '1.5', '0.8', '2.0', '6.4']);
  });

  it("lists skaters and goalies together, each a faint dash under the other kind's categories", () => {
    const root = draw('points', CATEGORIES, [SKATER, GOALIE]);

    expect(headings(root)).toEqual([
      'G',
      'A',
      'SOG',
      'PIM',
      'PPP',
      'BLK',
      'HIT',
      'W',
      'GAA',
      'SV%',
    ]);
    expect(cells(root)).toEqual([
      ['2.1', '3.0', '11.2', '1.5', '0.8', '2.0', '6.4', '—', '—', '—'],
      ['—', '—', '—', '—', '—', '—', '—', '1.4', '2.61', '0.908'],
    ]);
    // Seven skater categories on the goalie's row, three goalie ones on the skater's, and his ice time.
    expect(all(root, 'tbody td.not-his')).toHaveLength(11);
    // A rule before the first category, and another before the goalies' first.
    expect(all(root, 'thead .stat-col--start').map((cell) => words(cell))).toEqual(['G', 'W']);
    // Ice time a game: the skater's, and a dash on the goalie's row.
    expect(all(root, 'tbody td.toi-col').map((cell) => words(cell))).toEqual(['17:32', '—']);
  });

  it('draws no ice-time column over goalies alone', () => {
    const root = draw('points', CATEGORIES, [GOALIE]);

    expect(headings(root)).toEqual(['W', 'GAA', 'SV%']);
    expect(all(root, 'thead .stat-col--start')).toHaveLength(1);
    expect(all(root, '.toi-col').length).toBe(0);
  });

  it("keeps the whole list's columns on a page that has none of its goalies", () => {
    const root = draw('points', CATEGORIES, ROWS, 0, [...ROWS, GOALIE]);

    expect(headings(root)).toEqual([
      'G',
      'A',
      'SOG',
      'PIM',
      'PPP',
      'BLK',
      'HIT',
      'W',
      'GAA',
      'SV%',
    ]);
    // The skaters on the page have nothing of their own under the goalies' categories.
    expect(cells(root)[0].slice(7)).toEqual(['—', '—', '—']);
  });

  it("keeps the whole list's ice-time column on a page of goalies alone", () => {
    const root = draw('points', CATEGORIES, [GOALIE], 0, [SKATER, GOALIE]);

    expect(headings(root)).toHaveLength(10);
    expect(all(root, 'tbody td.toi-col').map((cell) => words(cell))).toEqual(['—']);
  });

  it('follows the league: other categories, other columns', () => {
    const root = draw('points', ['goals', 'assists', 'sv']);

    expect(headings(root)).toEqual(['G', 'A']);
    expect(cells(root)).toEqual([
      ['2.1', '3.0'],
      ['2.1', '3.0'],
    ]);
  });

  it('leaves a cell empty where the model gave the player no number, and keeps the column', () => {
    const bare: RankedFreeAgent = {
      ...SKATER,
      rank: 3,
      player: { ...SKATER_PLAYER, playerId: '3', projected: new Set(['goals']) },
    };
    const root = draw('points', ['goals', 'assists'], [SKATER, bare]);

    expect(cells(root)).toEqual([
      ['2.1', '3.0'],
      ['2.1', ''],
    ]);
    // A number left out is not a category he cannot have: blank, not the dash.
    expect(all(root, 'tbody td.not-his')).toHaveLength(0);
  });

  it('draws no stat cells where the league scores nothing for the players listed', () => {
    const root = draw('points', ['w']);

    expect(headings(root)).toEqual([]);
    expect(cells(root)).toEqual([[], []]);
  });

  // A 0.0 in grey read as another font beside the figures around it.
  it('shows a category he is projected nothing in like any other figure', () => {
    const idle: RankedFreeAgent = {
      ...SKATER,
      line: {
        ...SKATER_PLAYER.projection,
        stats: {
          scoring: scoringLine(SKATER_SCORING_STAT_KEYS, { ...SKATER_STATS, ppp: 0 }),
          utility: { gp: 3.75, toiPerGame: 1052 },
        },
      } as RankedFreeAgent['line'],
    };
    const root = draw('points', ['goals', 'ppp'], [idle]);

    const zero = all(root, 'td.stat-col').find((cell) => words(cell) === '0.0');
    expect(zero).toBeDefined();
    expect(zero?.classList.contains('nil')).toBe(false);
  });

  // The crest already says which club; the abbreviation beside it said it twice.
  it('names the club by its crest alone, which then carries the name for a screen reader', () => {
    const root = draw();

    expect(all(root, 'app-team-logo img').map((logo) => logo.getAttribute('alt'))).toEqual([
      'EDM',
      'TB',
    ]);
    expect(words(root.querySelector('.player-name'))).toBe('Top Scorer');
  });

  // A game only a drop opens takes the dropped player's place, so it sits beside the games.
  it('marks beside his games, in whole games, those only a drop makes room for', () => {
    const root = draw('points', CATEGORIES, [
      { ...SKATER, dropGames: 1.6 },
      { ...SECOND_SKATER, dropGames: 0.4 },
      GOALIE,
    ]);
    const marks = all(root, '.drop-games');

    expect(marks.map((mark) => words(mark))).toEqual(['+2']);
    // In the games cell, raised after his own four, and a mark rather than a control.
    expect(words(marks[0].parentElement)).toBe('4 +2');
    expect(marks[0].tagName).toBe('SPAN');
    expect(marks[0].getAttribute('aria-label')).toBe('2 additional games from a position drop.');

    const one = draw('points', CATEGORIES, [{ ...SKATER, dropGames: 1 }]);
    expect(
      one
        .querySelector('.drop-games')
        ?.getAttribute('aria-label')
        ?.startsWith('1 additional game from'),
    ).toBe(true);
  });

  // Counted by the page, the games are his already: no mark, but his score, his games and each
  // count in yellow, the games figure saying how many of them are his only with a drop.
  it('draws, once the page counts the games, his figures in yellow instead of marking them', () => {
    const root = drawWith({
      rows: [{ ...SKATER, dropGames: 1.6 }, GOALIE],
      scoringType: 'points',
      categories: CATEGORIES,
      dropsCounted: true,
    });
    const rows = all(root, 'tbody tr');

    expect(all(root, '.drop-games')).toHaveLength(0);
    expect(all(root, '.lift')).toHaveLength(0);
    // The score, the games and the categories he scores in; not the rate a game or the ice time.
    expect(all(rows[0], 'td.score .figure--drop')).toHaveLength(1);
    const his = all(rows[0], 'td.stat-col:not(.not-his)');
    expect(his.length).toBeGreaterThan(0);
    expect(all(rows[0], 'td.stat-col:not(.not-his) .figure--drop')).toHaveLength(his.length);
    expect(all(rows[0], 'td.not-his .figure--drop')).toHaveLength(0);
    expect(all(rows[0], '.figure--drop .per-game')).toHaveLength(0);
    expect(all(rows[0], 'td.toi-col .figure--drop')).toHaveLength(0);
    const games = rows[0].querySelector('.games-in-drop');
    expect(words(games)).toBe('4');
    // No tip of its own: the tick box's help says what the yellow means.
    expect(games?.getAttribute('role')).toBeNull();
    expect(games?.getAttribute('aria-label')).toBeNull();
    // The goalie, who has no such game, keeps his figures as they were.
    expect(all(rows[1], '.figure--drop')).toHaveLength(0);
  });

  // What the drop's games would give him is marked beside each number they move, and the score,
  // where the reader can take it or leave it; the figures and the order stay the list's own.
  describe('with the line a drop would give him', () => {
    const liftedLine = {
      ...SKATER_PLAYER.projection,
      stats: {
        scoring: scoringLine(SKATER_SCORING_STAT_KEYS, {
          ...SKATER_STATS,
          goals: 2.8,
          assists: 4,
          ppp: 0.8,
        }),
        utility: { gp: 5, toiPerGame: 1052 },
      },
    } as RankedFreeAgent['line'];
    const liftable: RankedFreeAgent = {
      ...SKATER,
      dropGames: 1.25,
      lifted: { line: liftedLine, score: 15 },
    };

    it('marks beside the score and each count that moves what the games would add, and nothing else', () => {
      const root = draw('points', ['goals', 'assists', 'ppp'], [liftable, GOALIE]);
      const row = all(root, 'tbody tr')[0];
      const figures = all(row, 'td.num:not(.rank-col)').map((cell) => words(cell));

      // His own figures, each with the mark after it: the score, the games, goals and assists.
      // Not the rate a game stacked under the score, the ice time, or the power-play points the
      // game leaves at 0.8. (Angular's `formatText` ran the rate into the score's mark, "+3.83.0/G",
      // having no space between them; `words` joins every run with one.)
      expect(figures).toEqual(['11.3 +3.8 3.0/G', '4 +1', '17:32', '2.1 +0.7', '3.0 +1.0', '0.8']);
      expect(all(row, '.lift').map((mark) => mark.getAttribute('aria-label'))).toEqual([
        'would add +3.8',
        'would add +0.7',
        'would add +1.0',
      ]);
      // The goalie, whom a drop adds nothing to, has none.
      expect(all(all(root, 'tbody tr')[1], '.lift')).toHaveLength(0);
    });

    // The marks hang off the figures, outside the cell's width; the table makes room for them in
    // every number column at once, so the one lifted row never widens a column on its own.
    it('keeps room for the marks in every number column while any row wears one', () => {
      const root = draw('points', CATEGORIES, [liftable, GOALIE]);

      expect(root.querySelector('table')?.classList.contains('free-agents-table--marked')).toBe(
        true,
      );
    });

    // Counted, nothing hangs off a figure, but the table keeps the room: ticking the box once
    // narrowed every number column under the reader's pointer.
    it('keeps the room once the games are counted, and none where no row has any', () => {
      const counted = drawWith({
        rows: [{ ...liftable, lifted: undefined }, GOALIE],
        scoringType: 'points',
        categories: CATEGORIES,
        dropsCounted: true,
      });
      expect(counted.querySelector('table')?.classList.contains('free-agents-table--marked')).toBe(
        true,
      );
      expect(all(counted, '.lift, .drop-games')).toHaveLength(0);

      const bare = draw('points', CATEGORIES, [SKATER, GOALIE]);
      expect(bare.querySelector('table')?.classList.contains('free-agents-table--marked')).toBe(
        false,
      );
    });

    it('marks nothing beside a score the games leave as it was', () => {
      const root = draw('points', CATEGORIES, [
        { ...liftable, lifted: { line: liftedLine, score: SKATER.score + 0.04 } },
      ]);

      expect(all(root, 'td.score .lift')).toHaveLength(0);
    });
  });

  // An add is what the list is a list of; only a claim changes what the reader does next.
  it('tags a player on waivers and nobody else', () => {
    const claim: RankedFreeAgent = {
      ...SECOND_SKATER,
      player: { ...SECOND_SKATER.player, availability: 'WAIVERS' },
    };
    const root = draw('points', CATEGORIES, [SKATER, claim]);
    const tags = all(root, '.player-status');

    expect(tags.length).toBe(1);
    expect(words(tags[0])).toBe('Waivers');
    // After the positions, not among them, where a W would read as a wing.
    expect(tags[0].parentElement?.classList.contains('player-role')).toBe(true);
    expect(words(root.querySelector('.player-row'))).not.toContain('Free agent');
  });

  // Ranked by a few categories, those are the columns the order is read from.
  it('marks the columns the list is ranked by, and steps the rest back', () => {
    const root = drawWith({
      rows: [SKATER],
      scoringType: 'category',
      categories: ['goals', 'ppp', 'sog'],
      focus: new Set<ScoringStatKey>(['ppp']),
    });

    const text = (selector: string) => all(root, selector).map((cell) => words(cell));
    expect(text('thead .stat-col--focus')).toEqual(['PPP']);
    expect(text('thead .stat-col--muted')).toEqual(['G', 'SOG']);
    expect(text('tbody .stat-col--focus')).toEqual(['0.8']);
  });

  it('names the score and the rate a game under it by how the league scores', () => {
    expect(description(scoreButton(draw('points')))).toBe(
      'Projected points, and per game under it',
    );
    expect(description(scoreButton(draw('category')))).toBe(
      'Z-Score across your categories, and per game under it',
    );
  });

  it('marks no column while the list is ranked by every category', () => {
    const root = draw('category', ['goals', 'ppp'], [SKATER]);

    expect(all(root, '.stat-col--focus, .stat-col--muted')).toHaveLength(0);
  });

  describe('percent rostered', () => {
    it("has no such column on a league's list", () => {
      const root = draw();

      expect(all(root, '.rostered-col')).toHaveLength(0);
    });

    it('is a column of its own beside the games on the demo list', () => {
      const rows: RankedFreeAgent[] = [
        { ...SKATER, player: { ...SKATER_PLAYER, percentRostered: 41 } },
        { ...SECOND_SKATER, player: { ...SECOND_SKATER.player, percentRostered: 3 } },
      ];
      const root = draw('points', CATEGORIES, rows);

      const heads = all(root, 'thead th').map((cell) => words(cell));
      expect(heads.indexOf('% Rost.')).toBe(heads.indexOf('GP') + 1);
      expect(all(root, 'td.rostered-col').map((cell) => words(cell))).toEqual(['41%', '3%']);
    });
  });

  // Added in the port: the page scrolls back to the top of the list on a new page (Angular's
  // `#listTop`, read as the host element), so the table hands it the element it is drawn in.
  it('hands the page the element it is drawn in', () => {
    const host = createRef<HTMLElement>();
    render(<FreeAgentsTable ref={host} rows={ROWS} scoringType="points" categories={CATEGORIES} />);

    expect(host.current?.tagName).toBe('APP-FREE-AGENTS-TABLE');
  });
});

describe('FreeAgentsTable headings', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  it('asks the page to sort by a heading pressed, and marks the column the list is sorted by', () => {
    const asked: string[] = [];
    const root = drawWith({
      rows: [SKATER, SECOND_SKATER],
      scoringType: 'points',
      categories: ['goals', 'blocks'],
      sort: { key: 'blocks', descending: true },
      onSortBy: (key) => asked.push(key),
    });

    const sorted = all(root, 'thead th[aria-sort]');
    expect(sorted.map((cell) => [words(cell), cell.getAttribute('aria-sort')])).toEqual([
      ['BLK', 'descending'],
    ]);

    const buttons = all(root, 'thead button.sort');
    expect(buttons.map((button) => words(button))).toEqual([
      'Player',
      'Points',
      'GP',
      'TOI',
      'G',
      'BLK',
    ]);
    for (const button of buttons) {
      fireEvent.click(button);
    }
    expect(asked).toEqual(['name', 'score', 'games', 'toi', 'goals', 'blocks']);
  });
});
