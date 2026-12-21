import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PlannerTeamRow } from '../../../../src/app/streamer-planner/planner-schedule-core';
import { loadTooltips } from '../../../shared/tooltip/tooltip';
import { TeamSchedules } from './team-schedules';

// Angular's team-schedules.spec.ts, case for case. Where Angular's calls the component's `sort`
// and `toggle` and reads its `sorted()` and `ariaSort()`, this one presses the headings and the
// team, and reads the drawn table.

function row(team: string, rank: number, score: number, games: number): PlannerTeamRow {
  return {
    team,
    games,
    homeGames: 1,
    awayGames: games - 1,
    offNightGames: 1,
    backToBacks: 0,
    favourable: 1,
    unfavourable: 0,
    score,
    rank,
    schedule: [
      {
        date: '2026-10-13',
        opponent: 'SJS',
        home: false,
        offNight: true,
        backToBack: true,
        opponentGoalsAgainst: 1.12,
        opponentGoalsFor: 1.08,
        skaterWorth: 1.351,
        goalieWorth: 1.1172,
        statWorth: {},
        plusMinusPerMinute: 0,
      },
    ],
  };
}

const ROWS: PlannerTeamRow[] = [
  row('EDM', 1, 3.5, 3),
  row('CGY', 2, 2.1, 4),
  row('BOS', 3, 1.9, 2),
];

const all = (root: ParentNode, selector: string): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(selector),
];

/** The text a reader sees in an element, its runs joined by a space as `ngMocks.formatText` does. */
const text = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('TeamSchedules', () => {
  // The column headings carry tooltips, whose code arrives with the first one drawn.
  beforeAll(async () => {
    await loadTooltips();
  });

  function draw() {
    const view = render(<TeamSchedules rows={ROWS} />);
    return view.container;
  }

  /** The teams, top to bottom. */
  const order = (root: HTMLElement) => all(root, 'tbody tr .team-name').map((name) => text(name));

  /** The sort button under a heading, by the heading's label. */
  const heading = (root: HTMLElement, label: string) => {
    const button = all(root, 'thead button.sort').find((candidate) => text(candidate) === label);
    if (!button) {
      throw new Error(`no heading ${label}`);
    }
    return button;
  };

  it('lists the teams best first, one row each', () => {
    const root = draw();
    const rows = all(root, 'tbody tr');

    expect(rows.length).toBe(3);
    expect(text(rows[0])).toContain('EDM');
    expect(text(rows[0])).toContain('3.50');
  });

  it('sorts by a column, most first, and the same column again the other way round', async () => {
    const user = userEvent.setup();
    const root = draw();

    await user.click(heading(root, 'GP'));
    expect(order(root)).toEqual(['CGY', 'EDM', 'BOS']);
    expect(heading(root, 'GP').closest('th')?.getAttribute('aria-sort')).toBe('descending');

    await user.click(heading(root, 'GP'));
    expect(order(root)).toEqual(['BOS', 'EDM', 'CGY']);

    await user.click(heading(root, 'Team'));
    expect(order(root)).toEqual(['BOS', 'CGY', 'EDM']);
  });

  it('keys the colours of the games over the table', () => {
    const root = draw();

    expect(all(root, '.legend-item').map((item) => text(item))).toEqual([
      'Favourable opponent',
      'Unfavourable opponent',
    ]);
  });

  it('opens a team to its games, the colour said in words to a screen reader', async () => {
    const user = userEvent.setup();
    const root = draw();
    const edm = all(root, 'tbody .team-toggle').find((toggle) => text(toggle).includes('EDM'));
    if (!edm) {
      throw new Error('no EDM row');
    }

    await user.click(edm);

    const game = root.querySelector('.game');
    expect(text(game)).toContain('at SJS');
    expect(game?.getAttribute('data-tier')).toBe('good');
    expect(text(game?.querySelector('.sr-only'))).toBe(', favourable opponent');
    expect(all(game!, '.game-tag').map((tag) => text(tag))).toEqual(['B2B', 'Off']);

    await user.click(edm);
    expect(all(root, '.game').length).toBe(0);
  });

  // Added in the port: the day is written in UTC, so a reader west or east of it sees the night
  // the API dated, not the one before or after. The specs run in three time zones to hold it.
  it("writes a game's day as the API dates it, whatever the reader's time zone", async () => {
    const user = userEvent.setup();
    const root = draw();

    await user.click(all(root, 'tbody .team-toggle')[0]);

    expect(text(root.querySelector('.game-day'))).toBe('Tue, Oct 13');
  });
});
