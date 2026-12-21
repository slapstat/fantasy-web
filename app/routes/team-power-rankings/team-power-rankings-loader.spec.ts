import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/team-power-rankings';

// What Angular's route table held for `/team-power-rankings`: signed in, and nothing else. The
// guard itself is held by app/session/guards.spec.ts.

const guards = vi.hoisted(() => ({
  authGuard: vi.fn<(request: Request) => Promise<null>>(),
}));

vi.mock('../../session/guards', () => ({ authGuard: guards.authGuard }));

const { clientLoader } = await import('./team-power-rankings');

describe("Team Power Rankings' loader", () => {
  const request = new Request('http://localhost/team-power-rankings?draft=d1');
  const load = () => clientLoader({ request } as Route.ClientLoaderArgs);

  beforeEach(() => {
    guards.authGuard.mockReset().mockResolvedValue(null);
  });

  it("runs Angular's one guard, the sign-in", async () => {
    expect(await load()).toBeNull();

    expect(guards.authGuard).toHaveBeenCalledWith(request);
  });

  it('sends a visitor to sign in', async () => {
    const login = new Response(null, { status: 302, headers: { Location: '/login' } });
    guards.authGuard.mockRejectedValue(login);

    await expect(load()).rejects.toBe(login);
  });
});
