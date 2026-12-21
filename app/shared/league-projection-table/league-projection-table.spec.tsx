import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { LeagueProjectionData } from '../../../src/app/draft-mode/league-projection';
import { LeagueProjectionTable } from './league-projection-table';

// Angular's league-projection-table.spec.ts, case for case. Angular's reads the component's own
// methods and signals; this reads what they draw and works the table as a reader does, by
// clicking a row, a header or a switch.

const data: LeagueProjectionData = {
  categoryColumns: [
    { key: 'goals', label: 'Goals', tooltip: null, decimals: 2, rawDecimals: 0, weight: null },
    {
      key: 'gaa',
      label: 'GAA',
      tooltip: 'Goals Against Average',
      decimals: 2,
      rawDecimals: 2,
      weight: null,
    },
  ],
  positionColumns: [
    { key: 'C', label: 'C', tooltip: 'Center', decimals: 1, rawDecimals: 1, weight: null },
    { key: 'D', label: 'D', tooltip: 'Defense', decimals: 1, rawDecimals: 1, weight: null },
  ],
  teams: [
    {
      teamId: 'a',
      name: 'Alpha',
      mine: true,
      total: 20,
      values: { goals: 6, gaa: -2, C: 10, D: 5 },
      // Six players — one more than the collapsed cap, so the "show all" toggle appears. Zacha
      // leads on goals despite a middling total, so sorting by Goals must reorder the rows.
      roster: [
        {
          name: 'McDavid',
          team: 'EDM',
          positions: ['C'],
          total: 9,
          values: { goals: 40, gaa: null },
          contributions: { goals: 40, gaa: null },
        },
        {
          name: 'Point',
          total: 7,
          values: { goals: 30, gaa: null },
          contributions: { goals: 30, gaa: null },
        },
        {
          name: 'Zacha',
          total: 5,
          values: { goals: 55, gaa: null },
          contributions: { goals: 55, gaa: null },
        },
        {
          name: 'Nylander',
          total: 4,
          values: { goals: 10, gaa: null },
          contributions: { goals: 10, gaa: null },
        },
        {
          name: 'Makar',
          total: 3,
          values: { goals: 8, gaa: null },
          contributions: { goals: 8, gaa: null },
        },
        {
          name: 'Oettinger',
          total: 2,
          values: { goals: null, gaa: 2.4 },
          contributions: { goals: null, gaa: -1 },
        },
      ],
      positionPlayers: {
        C: [
          { name: 'McDavid', value: 6 },
          { name: 'Point', value: 4 },
        ],
        D: [{ name: 'Makar', value: 5 }],
      },
    },
    {
      teamId: 'b',
      name: 'Bravo',
      mine: false,
      total: 30,
      values: { goals: 8, gaa: -1, C: 4, D: 12 },
      roster: [
        {
          name: 'Crosby',
          total: 6,
          values: { goals: 35, gaa: null },
          contributions: { goals: 35, gaa: null },
        },
        {
          name: 'Vasilevskiy',
          total: 4,
          values: { goals: null, gaa: 2.2 },
          contributions: { goals: null, gaa: -1.5 },
        },
      ],
      positionPlayers: {
        C: [{ name: 'Crosby', value: 4 }],
        D: [{ name: 'Josi', value: 12 }],
      },
    },
  ],
};

const LEADER = 'rgba(13, 148, 136';
const LAGGARD = 'rgba(234, 88, 12';

function draw(
  shown: LeagueProjectionData = data,
  scoringType: 'category' | 'points' = 'category',
  scoreHeading = 'Z-Score',
) {
  const view = render(
    <LeagueProjectionTable data={shown} scoringType={scoringType} scoreHeading={scoreHeading} />,
  );
  const root = view.container;
  const teamRow = (name: string) =>
    Array.from(root.querySelectorAll<HTMLElement>('tr.lp-row')).find(
      (row) => row.querySelector('.lp-team-name')?.textContent === name,
    )!;
  return {
    ...view,
    root,
    teamRow,
    /** The teams in the order the table ranks them. */
    teamOrder: () =>
      Array.from(root.querySelectorAll('tr.lp-row .lp-team-name')).map((name) => name.textContent),
    /** Each player row's name, in the order drawn; under one team only, if named. */
    players: (team?: string) => {
      const names: string[] = [];
      let under: string | null = null;
      for (const row of Array.from(root.querySelectorAll('tbody tr'))) {
        if (row.classList.contains('lp-row')) {
          under = row.querySelector('.lp-team-name')?.textContent ?? null;
        } else if (!team || under === team) {
          const name = row.querySelector('.lp-player-name')?.textContent;
          if (name) {
            names.push(name);
          }
        }
      }
      return names;
    },
    playerRow: (name: string) =>
      Array.from(root.querySelectorAll<HTMLElement>('tr.lp-player-row')).find(
        (row) => row.querySelector('.lp-player-name')?.textContent?.trim() === name,
      )!,
    open: (name: string) => userEvent.click(teamRow(name)),
    header: (label: string) =>
      Array.from(root.querySelectorAll<HTMLElement>('thead th')).find((th) =>
        th.textContent?.startsWith(label),
      )!,
    sortBy: (label: string) =>
      userEvent.click(
        Array.from(root.querySelectorAll<HTMLElement>('thead th')).find((th) =>
          th.textContent?.startsWith(label),
        )!,
      ),
    showAll: () => userEvent.click(root.querySelector<HTMLElement>('.lp-showall')!),
    breakdown: (label: 'By category' | 'By position') =>
      userEvent.click(screen.getByRole('tab', { name: label })),
  };
}

describe('LeagueProjectionTable', () => {
  it('defaults to category mode ranked by total descending', () => {
    const table = draw();

    expect(screen.getByRole('tab', { name: 'By category' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(table.teamOrder()).toEqual(['Bravo', 'Alpha']);
    const text = table.root.textContent;
    expect(text).toContain('Goals');
    expect(text).toContain('Z-Score');
  });

  it('sorts by a category column, defaulting to descending and toggling on repeat', async () => {
    const table = draw();

    await table.sortBy('Goals');
    expect(table.header('Goals').querySelector('svg.lucide-arrow-down')).not.toBeNull();
    expect(table.teamOrder()).toEqual(['Bravo', 'Alpha']);

    await table.sortBy('Goals');
    expect(table.header('Goals').querySelector('svg.lucide-arrow-up')).not.toBeNull();
    expect(table.teamOrder()).toEqual(['Alpha', 'Bravo']);
  });

  it('switches to the position breakdown', async () => {
    const table = draw();

    await table.breakdown('By position');

    const headings = Array.from(table.root.querySelectorAll('thead th')).map(
      (th) => th.textContent,
    );
    expect(headings.slice(2, -1)).toEqual(['C', 'D']);
    expect(table.root.textContent).not.toContain('Goals');
  });

  it('expands a category row into one row per player, capped until show-all is toggled', async () => {
    const table = draw();

    expect(table.teamRow('Alpha').getAttribute('aria-expanded')).toBe('false');

    await table.open('Alpha');

    expect(table.teamRow('Alpha').getAttribute('aria-expanded')).toBe('true');
    // Capped at the top five, each player listed exactly once — not repeated per category.
    expect(table.players()).toEqual(['McDavid', 'Point', 'Zacha', 'Nylander', 'Makar']);
    const toggle = table.root.querySelector('.lp-showall')!;
    expect(toggle.textContent?.trim()).toBe('Show all');
    expect(table.root.textContent).not.toContain('Oettinger');

    await table.showAll();

    expect(table.players()).toEqual([
      'McDavid',
      'Point',
      'Zacha',
      'Nylander',
      'Makar',
      'Oettinger',
    ]);

    await table.open('Alpha');
    expect(table.teamRow('Alpha').getAttribute('aria-expanded')).toBe('false');
    // Re-opened, it starts capped again: it forgot it was showing all.
    await table.open('Alpha');
    expect(table.root.querySelector('.lp-showall')?.textContent?.trim()).toBe('Show all');
    expect(table.players()).toHaveLength(5);
  });

  it('tags a parked player by his slot and fades one the team does not count', async () => {
    const slots: Record<string, string> = { Oettinger: 'IR+', Makar: 'NA' };
    const roster = data.teams[0].roster.map((row) =>
      row.name === 'Oettinger'
        ? { ...row, total: 0, fullValue: 1.5, reserveSlot: slots[row.name], counted: false }
        : { ...row, reserveSlot: slots[row.name] ?? null, counted: true },
    );
    const table = draw({ ...data, teams: [{ ...data.teams[0], roster }] });
    await table.open('Alpha');
    await table.showAll();

    const badge = (name: string) =>
      table.playerRow(name).querySelector('.lp-reserve-badge')?.textContent?.trim();
    expect(badge('Oettinger')).toBe('IR');
    expect(badge('Makar')).toBe('NA');
    expect(table.playerRow('Oettinger').classList).toContain('not-counted');
    expect(table.playerRow('McDavid').querySelector('.lp-reserve-badge')).toBeNull();
    expect(table.playerRow('McDavid').classList).not.toContain('not-counted');
  });

  it('counts what each lineup starts, or switched, every player in every game, teams included', async () => {
    // Every player starts only part of his games, and Oettinger none: the team does not count him.
    // Started in every game, Alpha (20 counted) outscores Bravo (30 counted).
    const roster = data.teams[0].roster.map((row) =>
      row.name === 'Oettinger'
        ? { ...row, total: 0, fullValue: 1.5, counted: false }
        : { ...row, fullValue: row.total + 1, counted: true },
    );
    const teams = [
      { ...data.teams[0], roster, fullTotal: 40, fullValues: { goals: 12, gaa: -1 } },
      { ...data.teams[1], fullTotal: 35, fullValues: { goals: 9, gaa: -1 } },
    ];
    const table = draw({ ...data, teams });
    await table.open('Alpha');
    await table.showAll();

    const totalOf = (name: string) =>
      table.playerRow(name).querySelector('.col-total')!.textContent?.trim();
    const teamRows = () =>
      Array.from(table.root.querySelectorAll('tr.lp-row')).map((row) =>
        Array.from(row.querySelectorAll('td'))
          .map((cell) => cell.textContent?.trim())
          .slice(1),
      );
    const switchTo = (label: string) =>
      userEvent.click(
        Array.from(
          table.root.querySelectorAll<HTMLElement>('[aria-label="Points basis"] button'),
        ).find((tab) => tab.textContent?.trim() === label)!,
      );

    expect(totalOf('Oettinger'), 'the team does not count him').toBe('—');
    expect(totalOf('McDavid')).toBe('9.00');
    expect(teamRows()).toEqual([
      ['Bravo', '8.00', '-1.00', '30.00'],
      ['AlphaYou', '6.00', '-2.00', '20.00'],
    ]);

    await switchTo('All games');
    expect(totalOf('Oettinger')).toBe('1.50');
    expect(totalOf('McDavid')).toBe('10.00');
    expect(teamRows(), 'ranked on every game').toEqual([
      ['AlphaYou', '12.00', '-1.00', '40.00'],
      ['Bravo', '9.00', '-1.00', '35.00'],
    ]);

    await switchTo('Team share');
    expect(totalOf('Oettinger')).toBe('—');
    expect(teamRows()[0][3]).toBe('30.00');

    const helpTip = () => table.root.querySelector('.lp-basis app-help-tip');
    expect(helpTip(), 'the explanation sits with its own switch').not.toBeNull();

    await switchTo('All games');
    await table.breakdown('By position');
    expect(
      table.root.querySelector('[aria-label="Points basis"]'),
      'a lineup slot is what starting decides',
    ).toBeNull();
    expect(helpTip(), 'nothing to explain without the switch').toBeNull();
    expect(teamRows()[0][3], 'back on what the lineups start').toBe('30.00');
  });

  it('puts a player the team does not count last on its share, under players below zero', async () => {
    // Category scores run below zero, so an uncounted player's 0 would rank him mid-roster.
    const changes: Record<string, object> = {
      Nylander: { total: 0, fullValue: 4, counted: false },
      Makar: { total: -3, fullValue: -3 },
    };
    const roster = data.teams[0].roster.map((row) => ({
      ...row,
      fullValue: row.total,
      counted: true,
      ...changes[row.name],
    }));
    const teams = [
      { ...data.teams[0], roster, fullTotal: 40, fullValues: { goals: 12, gaa: -1 } },
      { ...data.teams[1], fullTotal: 35, fullValues: { goals: 9, gaa: -1 } },
    ];
    const table = draw({ ...data, teams });
    await table.open('Alpha');
    await table.showAll();

    expect(table.players()).toEqual([
      'McDavid',
      'Point',
      'Zacha',
      'Oettinger',
      'Makar',
      'Nylander',
    ]);
    await table.sortBy('Z-Score');
    expect(table.players(), 'ascending too').toEqual([
      'Makar',
      'Oettinger',
      'Zacha',
      'Point',
      'McDavid',
      'Nylander',
    ]);
    await table.sortBy('Goals');
    expect(table.players().at(-1), 'on a stat column too').toBe('Nylander');

    await userEvent.click(screen.getByRole('tab', { name: 'All games' }));
    await table.sortBy('Z-Score');
    expect(table.players(), 'on every game he counts, and ranks by it').toEqual([
      'McDavid',
      'Point',
      'Zacha',
      'Nylander',
      'Oettinger',
      'Makar',
    ]);
  });

  it('offers no points switch where every player counts in full, as in a draft', async () => {
    const table = draw();
    await table.open('Alpha');
    expect(table.root.querySelector('[aria-label="Points basis"]')).toBeNull();
  });

  it("orders each team's player rows by the column the table is sorted on", async () => {
    const table = draw();

    await table.open('Alpha');

    // Default sort is total: rows lead with the highest-scoring player.
    expect(table.players()).toEqual(['McDavid', 'Point', 'Zacha', 'Nylander', 'Makar']);

    // Sort by Goals (desc): Zacha leads on goals (55) despite a middling total, so he rises.
    await table.sortBy('Goals');
    expect(table.players()).toEqual(['Zacha', 'McDavid', 'Point', 'Nylander', 'Makar']);

    // Ascending flips the order; the goalie (no goals) still sinks to the very bottom.
    await table.showAll();
    await table.sortBy('Goals');
    expect(table.players()).toEqual([
      'Makar',
      'Nylander',
      'Point',
      'McDavid',
      'Zacha',
      'Oettinger',
    ]);
  });

  it('expands teams independently, and keeps show-all scoped to the team it was toggled on', async () => {
    const table = draw();

    await table.open('Alpha');
    await table.open('Bravo');

    // Opening a second team must not close the first.
    expect(table.teamRow('Alpha').getAttribute('aria-expanded')).toBe('true');
    expect(table.teamRow('Bravo').getAttribute('aria-expanded')).toBe('true');

    await table.showAll();

    // Show-all belongs to Alpha alone — Bravo's list stays as it was.
    expect(table.root.querySelectorAll('.lp-showall.open')).toHaveLength(1);
    expect(table.players('Alpha')).toHaveLength(6);
    expect(table.players('Bravo')).toEqual(['Crosby', 'Vasilevskiy']);

    // Collapsing Alpha leaves Bravo open.
    await table.open('Alpha');
    expect(table.teamRow('Alpha').getAttribute('aria-expanded')).toBe('false');
    expect(table.teamRow('Bravo').getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps the per-cell lists in the position breakdown, where a player owns one slot', async () => {
    const table = draw();

    await table.breakdown('By position');
    await table.open('Alpha');

    // No roster rows here — each player already appears exactly once, inside their slot column.
    expect(table.root.querySelectorAll('tr.lp-player-row:not(.lp-lineup-row)')).toHaveLength(0);
    expect(table.root.querySelector('.lp-showall')).toBeNull();
    const centres = table.root.querySelector('tr.lp-lineup-row td.lp-slot')!;
    expect(
      Array.from(centres.querySelectorAll('.lp-slot-name')).map((name) => name.textContent),
    ).toEqual(['McDavid', 'Point']);
  });

  it('opens a team in the position breakdown into one lineup row under it, on its own cells', async () => {
    const table = draw();

    await table.breakdown('By position');
    await table.open('Alpha');

    // The team's own cells hold the totals and nothing else; the players are the row beneath.
    expect(table.root.querySelector('tr.lp-row ul')).toBeNull();
    const lineup = table.root.querySelectorAll('tr.lp-lineup-row');
    expect(lineup).toHaveLength(1);
    expect(lineup[0].querySelectorAll('td')).toHaveLength(
      table.root.querySelectorAll('thead th').length,
    );
    expect(lineup[0].textContent).toContain('McDavid');
    expect(lineup[0].textContent).toContain('Makar');

    // The club comes from the team's roster, by name; a player it does not name has none.
    const crestOf = (name: string) =>
      Array.from(lineup[0].querySelectorAll('li'))
        .find((item) => item.querySelector('.lp-slot-name')?.textContent === name)!
        .querySelector('app-team-logo')!;
    expect(crestOf('McDavid').querySelector('img')?.getAttribute('alt')).toBe('EDM');
    expect(crestOf('Makar').querySelector('img')).toBeNull();
    expect(crestOf('Makar').textContent).toBe('');
  });

  it("shortens a lineup player's first name to its initial, to fit his slot's column", async () => {
    const table = draw({
      ...data,
      teams: [
        {
          ...data.teams[0],
          positionPlayers: {
            C: [
              { name: 'Connor McDavid', value: 6 },
              { name: 'Jordan Staal', value: 2 },
              { name: 'Jared Staal', value: 1 },
            ],
          },
        },
      ],
    });
    await table.breakdown('By position');
    await table.open('Alpha');

    const names = Array.from(table.root.querySelectorAll('.lp-slot-name')).map(
      (name) => name.textContent,
    );
    expect(names).toContain('C. McDavid');
    // Two names one short form would stand for keep their full names.
    expect(names).toContain('Jordan Staal');
    expect(names).toContain('Jared Staal');
  });

  it('shows each stat weight under the column header in a points league, and never elsewhere', () => {
    const pointsData: LeagueProjectionData = {
      ...data,
      categoryColumns: [
        { key: 'goals', label: 'Goals', tooltip: null, decimals: 1, rawDecimals: 0, weight: 3 },
        {
          key: 'gaa',
          label: 'GAA',
          tooltip: 'Goals Against Average',
          decimals: 1,
          rawDecimals: 2,
          weight: -1,
        },
      ],
    };

    const points = draw(pointsData, 'points', 'Total Points');
    const pointsText = points.root.textContent;
    points.unmount();

    expect(pointsText).toContain('×3');
    expect(pointsText).toContain('×-1');

    // The shared fixture is a category league — the builder leaves its weights null, so no
    // multiplier should be rendered at all.
    expect(draw().root.textContent).not.toContain('×');
  });

  it('shades cells on a diverging teal-orange scale, including the total column', () => {
    const table = draw({
      ...data,
      // A column no team has a value in, to show what a missing value is drawn in.
      categoryColumns: [
        ...data.categoryColumns,
        {
          key: 'assists',
          label: 'Assists',
          tooltip: null,
          decimals: 2,
          rawDecimals: 0,
          weight: null,
        },
      ],
    });
    const heat = (team: string, cell: number) =>
      table
        .teamRow(team)
        .querySelectorAll<HTMLElement>('.lp-heat')
        [cell].style.getPropertyValue('--heat');

    // Column leader trends teal, laggard orange (goals: a=6 is the min, b=8 the max).
    expect(heat('Bravo', 0)).toContain(LEADER);
    expect(heat('Alpha', 0)).toContain(LAGGARD);

    // The total column carries the same heat (a.total=20 min, b.total=30 max).
    expect(heat('Bravo', 3)).toContain(LEADER);
    expect(heat('Alpha', 3)).toContain(LAGGARD);

    // Missing values stay clear.
    expect(heat('Bravo', 2)).toEqual('transparent');
  });

  it('draws the heat as a chip inside each team cell, the pinned total included', () => {
    const table = draw();
    const bravo = table.root.querySelector<HTMLElement>('tr.lp-row')!;

    // Bravo leads on total and on goals: both chips carry the leader's tint, and the cells
    // themselves stay the row's own opaque colour for the pinned columns to scroll over.
    const chips = Array.from(bravo.querySelectorAll<HTMLElement>('.lp-heat'));
    expect(chips).toHaveLength(data.categoryColumns.length + 1);
    expect(chips[0].style.getPropertyValue('--heat')).toContain(LEADER);
    expect(chips.at(-1)?.style.getPropertyValue('--heat')).toContain(LEADER);
    expect(bravo.querySelector<HTMLElement>('td.col-total')!.style.background).toBe('');
  });

  // The row once spanned the stat columns and the score with one cell, which cut the score
  // column's divider and the sorted column's marking in two at exactly that row.
  it('gives the show-all row a cell under every column, so no column breaks at it', async () => {
    const table = draw();
    await table.open('Alpha');
    await table.sortBy('Goals');

    const row = table.root.querySelector('tr.lp-showall-row')!;
    const headers = table.root.querySelectorAll('thead th');
    expect(row.querySelectorAll('td')).toHaveLength(headers.length);
    expect(row.querySelector('td[colspan]')).toBeNull();
    expect(row.querySelector('td.col-total')).not.toBeNull();
    expect(row.querySelectorAll('td.sorted')).toHaveLength(1);
  });

  it("stresses the team's best figure in each column of its player rows", async () => {
    const table = draw();
    await table.open('Alpha');
    await table.showAll();
    const cell = (name: string, column: number) =>
      table.playerRow(name).querySelectorAll('td.lp-num')[column];

    // Zacha gives Alpha the most goals; McDavid, for all his total, does not.
    expect(cell('Zacha', 0).classList).toContain('best');
    expect(cell('McDavid', 0).classList).not.toContain('best');
    // A stat that is not his kind is never his best.
    expect(cell('Oettinger', 0).classList).not.toContain('best');
    expect(cell('Oettinger', 1).classList).toContain('best');
  });

  it('rules off the goalie stats from the skater stats, in the category breakdown only', async () => {
    const table = draw();

    const ruled = () => table.root.querySelectorAll('thead th.group-start');
    expect(ruled()).toHaveLength(1);
    expect(ruled()[0].textContent).toBe('GAA');

    await table.breakdown('By position');
    expect(ruled()).toHaveLength(0);
  });

  it('leads each player with his club crest only where the rows came with clubs', async () => {
    const table = draw();
    await table.open('Alpha');

    // One row names a club, so every row keeps the slot and the names stay in line.
    expect(table.root.querySelectorAll('tr.lp-player-row app-team-logo')).toHaveLength(5);
    expect(table.root.querySelectorAll('app-position-chips')).toHaveLength(1);
    table.unmount();

    const bare = draw({
      ...data,
      teams: data.teams.map((team) => ({
        ...team,
        roster: team.roster.map((row) => ({ ...row, team: null })),
      })),
    });
    await bare.open('Alpha');
    expect(bare.root.querySelector('app-team-logo')).toBeNull();
  });

  it('pins the total column and casts its edge shadow only while columns sit beneath it', () => {
    const table = draw();
    const wrap = table.root.querySelector<HTMLElement>('.lp-wrap')!;

    // jsdom lays nothing out, so the table never overflows here and the shadow stays off.
    expect(wrap.classList.contains('has-more')).toBe(false);

    // A table wider than its box, scrolled to its start: columns sit under the pinned score.
    Object.defineProperty(wrap, 'scrollWidth', { configurable: true, value: 900 });
    Object.defineProperty(wrap, 'clientWidth', { configurable: true, value: 400 });
    fireEvent.scroll(wrap);
    expect(wrap.classList.contains('has-more')).toBe(true);
  });
});
