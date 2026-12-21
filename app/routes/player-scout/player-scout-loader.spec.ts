import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/player-scout';

// What Angular's app.routes.spec.ts held for `/player-scout` before the page moved: both guards,
// the sign-in first, then the BFF's switch. Each guard is held by app/session/guards.spec.ts.

const guards = vi.hoisted(() => ({
  ran: [] as string[],
  authGuard: vi.fn<(request: Request) => Promise<null>>(),
  playerScoutEnabledGuard: vi.fn<() => Promise<null>>(),
}));

vi.mock('../../session/guards', () => ({
  authGuard: guards.authGuard,
  playerScoutEnabledGuard: guards.playerScoutEnabledGuard,
}));

const { clientLoader } = await import('./player-scout');

describe("Player Scout's loader", () => {
  const request = new Request('http://localhost/player-scout');
  const load = () => clientLoader({ request } as Route.ClientLoaderArgs);

  beforeEach(() => {
    guards.ran.length = 0;
    guards.authGuard.mockReset().mockImplementation(() => {
      guards.ran.push('authGuard');
      return Promise.resolve(null);
    });
    guards.playerScoutEnabledGuard.mockReset().mockImplementation(() => {
      guards.ran.push('playerScoutEnabledGuard');
      return Promise.resolve(null);
    });
  });

  it("runs Angular's two guards in its order: the sign-in, then the BFF's switch", async () => {
    await load();

    expect(guards.ran).toEqual(['authGuard', 'playerScoutEnabledGuard']);
    expect(guards.authGuard).toHaveBeenCalledWith(request);
  });

  // Angular runs its guards side by side and takes the sign-in's answer first: the reader is sent
  // to sign in whatever the BFF would have said.
  it('sends a visitor to sign in without asking whether the page is served', async () => {
    const login = new Response(null, { status: 302, headers: { Location: '/login' } });
    guards.authGuard.mockRejectedValue(login);

    await expect(load()).rejects.toBe(login);
    expect(guards.playerScoutEnabledGuard).not.toHaveBeenCalled();
  });
});
