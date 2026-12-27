import { act, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Goalie, Player, Skater } from '../../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../../src/app/models/position.model';
import type { GoalieStats, SkaterStats } from '../../../../src/app/models/projection.model';
import {
  GOALIE_SCORING_STAT_KEYS,
  SKATER_SCORING_STAT_KEYS,
} from '../../../../src/app/models/stat-key.model';
import { renderAt } from '../../../testing/render-at';
import { WithQueryClient } from '../../../testing/with-query-client';
import { HIGHLIGHT_HOLD_MS, LandingLineup } from './landing-lineup';

// Angular's landing-lineup.spec.ts, case for case.

const mocks = vi.hoisted(() => ({ getPlayers: vi.fn<() => Promise<Player[]>>() }));

vi.mock('../../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../../projections/projection-api')>()),
  getPlayers: () => mocks.getPlayers(),
}));

const zeroed = (keys: readonly string[]) => Object.fromEntries(keys.map((key) => [key, 0]));

function skater(
  id: number,
  name: string,
  positions: SkaterPosition[],
  scoring: Partial<SkaterStats['scoring']>,
): Skater {
  return {
    id,
    type: 'skater',
    name,
    teamAbbrev: 'EDM',
    positions: new Set(positions),
    stats: {
      scoring: { ...zeroed(SKATER_SCORING_STAT_KEYS), ...scoring },
      utility: { gp: 82, toiPerGame: 1200 },
    } as unknown as SkaterStats,
  };
}

function goalie(id: number, name: string, w: number): Goalie {
  return {
    id,
    type: 'goalie',
    name,
    teamAbbrev: 'WPG',
    stats: {
      scoring: { ...zeroed(GOALIE_SCORING_STAT_KEYS), w, sv: 1500, ga: 120, gs: 60 },
      utility: { gp: 62 },
    } as unknown as GoalieStats,
  };
}

describe('LandingLineup', () => {
  // Two centres: one scores his goals, the other his assists, so which leads the card depends on
  // the weights the visitor types.
  const sniper = skater(1, 'Auston Matthews', ['C'], { goals: 60, assists: 20 });
  const playmaker = skater(2, 'Connor McDavid', ['C'], { goals: 30, assists: 90 });
  const winger = skater(3, 'Kirill Kaprizov', ['LW'], { goals: 40, assists: 50 });
  const starter = goalie(4, 'Connor Hellebuyck', 40);
  const players = [sniper, playmaker, winger, starter];

  beforeEach(() => {
    mocks.getPlayers.mockReset().mockResolvedValue(players);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function names(el: HTMLElement): (string | undefined)[] {
    return Array.from(el.querySelectorAll('.lineup-row')).map((row) =>
      row.querySelector('.player-name')?.textContent?.trim(),
    );
  }

  const draw = () =>
    renderAt(
      <WithQueryClient>
        <LandingLineup />
      </WithQueryClient>,
    ).container;

  async function render() {
    const el = draw();
    await waitFor(() => expect(el.querySelector('.sr-only')).toBeNull());
    return el;
  }

  it('fills the slots from the real pool, ranked by the default weights', async () => {
    const el = await render();

    // Goals weigh 4.5 and assists 3: McDavid's 30 and 90 (405) beat Matthews' 60 and 20 (330), so
    // McDavid takes the first C slot.
    expect(names(el)).toEqual([
      'Connor McDavid',
      'Auston Matthews',
      'Kirill Kaprizov',
      undefined, // RW: nobody eligible, the slot waits
      undefined, // D
      undefined, // D
      'Connor Hellebuyck',
    ]);
    expect(el.querySelector('th.col-score')?.textContent?.trim()).toBe('Fan Pts');
  });

  it('refills the slots when a weight changes, and holds a highlight on the ones that moved', async () => {
    const el = await render();
    // Fake timers only once the pool has landed: waiting for it takes the real ones.
    vi.useFakeTimers();
    const goals = el.querySelectorAll<HTMLInputElement>('.weight-input')[0];

    // Goals worth 20 each: 60 goals now beat 90 assists.
    fireEvent.change(goals, { target: { value: '20' } });

    expect(names(el).slice(0, 2)).toEqual(['Auston Matthews', 'Connor McDavid']);
    const changed = Array.from(el.querySelectorAll('.lineup-row--changed')).map((row) =>
      row.querySelector('.player-name')?.textContent?.trim(),
    );
    expect(changed).toEqual(['Auston Matthews', 'Connor McDavid']);

    act(() => {
      vi.advanceTimersByTime(HIGHLIGHT_HOLD_MS - 1);
    });
    expect(el.querySelectorAll('.lineup-row--changed').length).toBe(2);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(el.querySelectorAll('.lineup-row--changed').length).toBe(0);
  });

  it('does not highlight the first filling', async () => {
    const el = await render();

    expect(names(el)[0]).toBe('Connor McDavid');
    expect(el.querySelectorAll('.lineup-row--changed').length).toBe(0);
  });

  it('switches to the z-score in a category league', async () => {
    const el = await render();

    fireEvent.click(el.querySelectorAll('.segmented button')[1]);

    expect(el.querySelector('th.col-score')?.textContent?.trim()).toBe('Z-score');
  });

  it('keeps the slots, as waiting rows, while the pool has not arrived', async () => {
    mocks.getPlayers.mockReturnValue(new Promise(() => undefined));
    const el = draw();

    expect(await waitFor(() => el.querySelectorAll('.sr-only').length)).toBe(7);
    expect(el.querySelectorAll('.lineup-row').length).toBe(7);
    expect(el.querySelectorAll('.pending-bar--name').length).toBe(7);
  });

  it('shows the error state, with a way to try again, when the pool cannot be read', async () => {
    mocks.getPlayers.mockRejectedValue(new Error('down'));
    const el = draw();

    await waitFor(() => expect(el.querySelector('app-error-state')).toBeTruthy());
    expect(el.querySelector('.lineup-table')).toBeNull();

    const answer = Promise.withResolvers<Player[]>();
    mocks.getPlayers.mockReturnValue(answer.promise);
    fireEvent.click(el.querySelector('app-error-state button')!);
    // Angular's resource keeps the failure until the new answer lands, and so does the card.
    expect(el.querySelector('app-error-state')).toBeTruthy();
    answer.resolve(players);

    await waitFor(() => expect(el.querySelector('app-error-state')).toBeNull());
    expect(names(el)[0]).toBe('Connor McDavid');
  });
});
