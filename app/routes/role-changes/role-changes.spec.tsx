import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoleChangeListResponse } from '../../../src/app/api/models/role-change-list-response';
import { createQueryClient } from '../../http/query-client';
import { renderAt } from '../../testing/render-at';

// Angular's role-changes.spec.ts, case for case. Angular's spec stands in for `Api.invoke`; this
// stands in for the one call the page makes through it.

const mocks = vi.hoisted(() => ({
  roleChanges: vi.fn<(recentGames: number) => Promise<RoleChangeListResponse>>(),
}));

vi.mock('./role-changes-api', async (original) => ({
  ...(await original<typeof import('./role-changes-api')>()),
  roleChanges: (recentGames: number) => mocks.roleChanges(recentGames),
}));

const { default: RoleChanges } = await import('./role-changes');

const ANSWER: RoleChangeListResponse = {
  season: 2026,
  recentGames: 5,
  players: [
    {
      playerId: 1,
      name: 'Vasily Podkolzin',
      teamAbbrev: 'EDM',
      defence: false,
      recent: { games: 4, toiPerGame: 1080, ppToiPerGame: 240, ppShare: 0.8 },
      baseline: { games: 70, toiPerGame: 720, ppToiPerGame: 10, ppShare: 0.05 },
      baselineSource: 'LAST_SEASON',
      firstRecentGameDate: '2026-09-29',
      lastRecentGameDate: '2026-10-04',
      listedBefore: { seenOn: '2026-09-28', line: 'f4', outOfLineup: false },
      listedNow: { seenOn: '2026-10-04', line: 'f2', powerPlayUnit: 1, outOfLineup: false },
    },
    {
      playerId: 2,
      name: 'Ryan Nugent-Hopkins',
      teamAbbrev: 'EDM',
      defence: false,
      recent: { games: 4, toiPerGame: 900, ppToiPerGame: 60, ppShare: 0.2 },
      baseline: { games: 75, toiPerGame: 1150, ppToiPerGame: 220, ppShare: 0.75 },
      baselineSource: 'LAST_SEASON',
      firstRecentGameDate: '2026-09-29',
      lastRecentGameDate: '2026-10-04',
    },
  ],
};

/** Lets the request the page made land, and what it set off run. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 3; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

describe('RoleChangesComponent', () => {
  let view: ReturnType<typeof renderAt>;

  beforeEach(async () => {
    mocks.roleChanges.mockReset().mockResolvedValue(ANSWER);
    view = renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <RoleChanges />
      </QueryClientProvider>,
      '/role-changes',
    );
    await flush();
  });

  function names(): string[] {
    return Array.from(view.container.querySelectorAll('tbody .name')).map((cell) =>
      (cell.textContent ?? '').trim(),
    );
  }

  it('opens on the risers in ice, with the lineup page move beside them', () => {
    expect(mocks.roleChanges).toHaveBeenCalledWith(5);
    expect(names()).toEqual(['Vasily Podkolzin']);
    const body = view.container.querySelector('tbody')!;
    expect(body.textContent).toContain('+6:00');
    expect(body.textContent).toContain('L4');
    expect(view.container.querySelector('.lineup .badge app-icon')).not.toBeNull();
  });

  it('shows the fallers one switch away', async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Falling' }));

    expect(names()).toEqual(['Ryan Nugent-Hopkins']);
  });

  // Not in Angular's spec: the club is optional in the BFF's answer, and Angular draws none for a
  // skater without one, where a template string would write "undefined".
  it('writes no club for a skater the answer gives none', async () => {
    const clubless = { ...ANSWER.players[0], teamAbbrev: undefined };
    mocks.roleChanges.mockResolvedValue({ ...ANSWER, recentGames: 3, players: [clubless] });
    fireEvent.change(view.container.querySelector('select')!, { target: { value: '3' } });
    await flush();

    expect(view.container.querySelector('tbody .meta')?.textContent).toEqual(
      '  · F · vs last season ',
    );
  });

  it('asks again for another stretch of games', async () => {
    const select = view.container.querySelector('select')!;
    fireEvent.change(select, { target: { value: '10' } });
    await flush();

    expect(mocks.roleChanges).toHaveBeenLastCalledWith(10);
  });
});
