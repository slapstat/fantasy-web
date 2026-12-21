import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/streamer-planner';

// What Angular's route table held for `/streamer-planner` before the page moved: the sign-in
// guard alone (`canActivate: [authGuard]`). The guard itself is held by app/session/guards.spec.ts.

const guards = vi.hoisted(() => ({
  authGuard: vi.fn<(request: Request) => Promise<null>>(),
}));

vi.mock('../../session/guards', () => ({ authGuard: guards.authGuard }));

const { clientLoader } = await import('./streamer-planner');

describe("The Streamer Planner's loader", () => {
  const request = new Request('http://localhost/streamer-planner');
  const load = () => clientLoader({ request } as Route.ClientLoaderArgs);

  beforeEach(() => {
    guards.authGuard.mockReset().mockResolvedValue(null);
  });

  it("runs Angular's one guard, the sign-in, on the request being loaded", async () => {
    await expect(load()).resolves.toBeNull();

    expect(guards.authGuard).toHaveBeenCalledWith(request);
  });

  it('turns a signed-out reader away as the guard says', async () => {
    const login = new Response(null, { status: 302, headers: { Location: '/login' } });
    guards.authGuard.mockImplementation(() => {
      // A guard turns a navigation away by throwing React Router's redirect, a Response.
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw login;
    });

    await expect(load()).rejects.toBe(login);
  });
});
