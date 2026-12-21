import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/whos-hot';

// What Angular's app.routes.spec.ts held for `/whos-hot` before the page moved: both guards, the
// build's switch first, then the sign-in. Each guard is held by app/session/guards.spec.ts.

const guards = vi.hoisted(() => ({
  ran: [] as string[],
  whosHotEnabledGuard: vi.fn<() => null>(),
  authGuard: vi.fn<(request: Request) => Promise<null>>(),
}));

vi.mock('../../session/guards', () => ({
  whosHotEnabledGuard: guards.whosHotEnabledGuard,
  authGuard: guards.authGuard,
}));

const { clientLoader } = await import('./whos-hot');

describe("Who's Hot's loader", () => {
  const request = new Request('http://localhost/whos-hot');
  const load = () => clientLoader({ request } as Route.ClientLoaderArgs);

  beforeEach(() => {
    guards.ran.length = 0;
    guards.whosHotEnabledGuard.mockReset().mockImplementation(() => {
      guards.ran.push('whosHotEnabledGuard');
      return null;
    });
    guards.authGuard.mockReset().mockImplementation(() => {
      guards.ran.push('authGuard');
      return Promise.resolve(null);
    });
  });

  it("runs Angular's two guards in its order: the build's switch, then the sign-in", async () => {
    await load();

    expect(guards.ran).toEqual(['whosHotEnabledGuard', 'authGuard']);
    expect(guards.authGuard).toHaveBeenCalledWith(request);
  });

  it('sends a build without the page home rather than to sign in', async () => {
    const home = new Response(null, { status: 302, headers: { Location: '/' } });
    guards.whosHotEnabledGuard.mockImplementation(() => {
      // A guard turns a navigation away by throwing React Router's redirect, a Response.
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw home;
    });

    await expect(load()).rejects.toBe(home);
    expect(guards.authGuard).not.toHaveBeenCalled();
  });
});
