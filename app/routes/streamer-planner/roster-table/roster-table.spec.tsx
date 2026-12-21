import { render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Projection } from '../../../../src/app/models/projection.model';
import {
  type ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
} from '../../../../src/app/models/stat-key.model';
import {
  LOWEST_FIRST,
  type RosterRow,
  type RosterSort,
  type RosterSortKey,
} from '../../../../src/app/streamer-planner/planner-roster';
import type { PlannerDay } from '../../../../src/app/streamer-planner/planner-schedule-core';
import { loadTooltips } from '../../../shared/tooltip/tooltip';
import { RosterTable } from './roster-table';

// Angular's roster-table.spec.ts, case for case, and one more for the night marks' tips. Where
// Angular's subscribes to the `sortBy` output, this one hands the table an `onSortBy`.

function scoringLine<K extends string>(keys: readonly K[], set: Record<string, number>) {
  return keys.reduce(
    (line, key) => ({ ...line, [key]: set[key] ?? 0 }),
    {} as Record<K, number>,
  ) as never;
}

function skater(playerId: string, goals: number, assists: number): Projection {
  return {
    type: 'skater',
    playerId: Number(playerId),
    stats: {
      scoring: scoringLine(SKATER_SCORING_STAT_KEYS, { goals, assists }),
      utility: { gp: 3, toiPerGame: 1052 },
    },
  };
}

const NIGHTS: PlannerDay[] = [
  { date: '2026-10-13', games: 3, offNight: true },
  { date: '2026-10-15', games: 9, offNight: false },
];

function row(
  playerId: string,
  name: string,
  rank: number,
  score: number,
  games: number,
  statuses: ('start' | 'bench' | 'none')[],
  out = false,
): RosterRow {
  const projection = skater(playerId, 2, 1);
  return {
    player: {
      playerId,
      name,
      teamAbbrev: 'EDM',
      type: 'skater',
      positions: ['C'],
      out,
      injuryStatus: out ? 'IR' : undefined,
      clubGames: 3,
      expectedGames: 3,
      projected: new Set(['goals', 'assists']),
      projection,
    },
    line: games > 0 ? projection : skater(playerId, 0, 0),
    score,
    rank,
    games,
    clubGames: 2,
    nights: NIGHTS.map((day, index) => ({ date: day.date, status: statuses[index] })),
  };
}

const ROWS: RosterRow[] = [
  row('1', 'Benched Every Night', 1, 0, 0, ['bench', 'bench']),
  row('2', 'Out Injured', 2, 0, 0, ['none', 'none'], true),
  row('3', 'Starts One', 3, 4, 1, ['start', 'bench']),
  row('4', 'Starts Both', 4, 8, 2, ['start', 'start']),
];

const CATEGORIES: ScoringStatKey[] = ['goals', 'assists', 'w'];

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

/** The bubble's text, wherever Base UI portals it; empty while none shows. */
const bubbleText = () => document.querySelector('[role="tooltip"]')?.textContent ?? '';

describe('RosterTable', () => {
  // The headings and the nights carry tooltips, whose code arrives with the first one drawn.
  beforeAll(async () => {
    await loadTooltips();
  });

  function draw(sort?: RosterSort, onSortBy?: (key: RosterSortKey) => void) {
    const view = render(
      <RosterTable
        rows={ROWS}
        nights={NIGHTS}
        scoringType="points"
        categories={CATEGORIES}
        sort={sort ?? LOWEST_FIRST}
        onSortBy={onSortBy}
      />,
    );
    return view.container;
  }

  it('draws the starts beside the games, set off where he sits some or all of them', () => {
    const root = draw();
    const starts = all(root, 'td.starts-col .starts');

    // The player who is out has no starts cell to set off: his whole row is dashes, below.
    expect(starts.map((cell) => words(cell))).toEqual(['0', '1', '2']);
    expect(starts.map((cell) => cell.classList.contains('starts--none'))).toEqual([
      true,
      false,
      false,
    ]);
    expect(starts.map((cell) => cell.classList.contains('starts--some'))).toEqual([
      false,
      true,
      false,
    ]);
    expect(all(root, 'td.games-col').map((cell) => words(cell))).toEqual(['2', '—', '2', '2']);
    expect(all(root, 'tr.player-row--benched .player-name').map((c) => words(c))).toEqual([
      'Benched Every Night',
    ]);
  });

  it('writes the score a start under the score, and none for a player who starts none', () => {
    const root = draw();
    const scores = all(root, 'tbody td.score');

    expect(scores.map((cell) => words(cell))).toEqual(['0.0', '—', '4.0 4.0/G', '8.0 4.0/G']);
    expect(all(root, 'td.rate-col')).toHaveLength(0);
    expect(all(root, 'thead button.sort').map((button) => words(button))).not.toContain('Per gm');
  });

  it('fades a player who is out and writes a dash in every figure, not a score', () => {
    const root = draw();
    const outRows = all(root, 'tr.player-row--out');
    expect(outRows).toHaveLength(1);
    const line = outRows[0];
    expect(words(line.querySelector('.player-name'))).toBe('Out Injured');
    expect(all(line, 'td.num').map((cell) => words(cell))).toEqual(['—', '—', '—', '—', '—', '—']);
    expect(all(line, '.per-game')).toHaveLength(0);
    // The nights keep their marks: each says he has no game.
    expect(all(line, '.night--none')).toHaveLength(2);
  });

  it('marks each counted night as a start, a bench or no game, each saying which', () => {
    const root = draw();
    const heads = all(root, 'th.night-col');
    expect(heads.map((head) => words(head.querySelector('.night-day')))).toEqual(['Tue', 'Thu']);
    expect(heads.map((head) => words(head.querySelector('.night-date')))).toEqual(['13', '15']);

    const marks = all(root, 'tbody tr').map((line) =>
      all(line, '.night').map((mark) => mark.getAttribute('aria-label')),
    );
    expect(marks).toEqual([
      ['Tue Oct 13: on the bench', 'Thu Oct 15: on the bench'],
      ['Tue Oct 13: no game', 'Thu Oct 15: no game'],
      ['Tue Oct 13: starts', 'Thu Oct 15: on the bench'],
      ['Tue Oct 13: starts', 'Thu Oct 15: starts'],
    ]);
    expect(all(root, '.night--start')).toHaveLength(3);
    expect(all(root, '.night--bench')).toHaveLength(3);
    expect(all(root, '.night--none')).toHaveLength(2);
  });

  it("tags a player who is out by his status, and writes his line in the league's categories", () => {
    const root = draw();
    expect(words(root.querySelector('.player-out'))).toBe('IR');
    // Only the categories someone has a number for are columns: no goalie column here.
    expect(all(root, 'thead .stat-col').map((cell) => words(cell))).toEqual(['G', 'A']);
    const cells = all(root, 'tbody tr').map((line) =>
      all(line, 'td.stat-col').map((cell) => words(cell)),
    );
    expect(cells[0]).toEqual(['0.0', '0.0']);
    expect(cells[3]).toEqual(['2.0', '1.0']);
  });

  it('shows the order it is in, and asks the page to sort by a heading pressed', async () => {
    const user = userEvent.setup();
    const sorted: string[] = [];
    const root = draw({ key: 'games', descending: true }, (key) => sorted.push(key));

    const heading = root.querySelector('th.starts-col');
    expect(heading?.getAttribute('aria-sort')).toBe('descending');
    await user.click(heading!.querySelector('button')!);
    await user.click(all(root, 'thead th')[3].querySelector('button')!);
    expect(sorted).toEqual(['games', 'clubGames']);
  });

  // Added in the port. Angular's mark toggles its tip on a press, but the tooltip's own press
  // listener hides it first, so every press ends with the tip up: a tap on a phone opens it and
  // a second tap leaves it open. Its label already says the night, so no description repeats it.
  it('opens its tip on a press, and a second press leaves it open', async () => {
    const user = userEvent.setup();
    const root = draw();
    const mark = all(root, 'tbody tr')[0].querySelector<HTMLElement>('.night')!;

    expect(mark.getAttribute('aria-describedby')).toBeNull();

    await user.click(mark);
    await waitFor(() => expect(bubbleText()).toBe('Tue Oct 13: on the bench'));

    await user.click(mark);
    await waitFor(() => expect(bubbleText()).toBe('Tue Oct 13: on the bench'));
  });
});
