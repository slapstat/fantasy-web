import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/start-bench';

// What Angular's route table gave `/start-bench` (`canActivate: [authGuard,
// startBenchEnabledGuard]`), which its app.routes.spec.ts never checked: both guards, the sign-in
// first, then the BFF's switch. Each guard is held by app/session/guards.spec.ts.

const guards = vi.hoisted(() => ({
  ran: [] as string[],
  authGuard: vi.fn<(request: Request) => Promise<null>>(),
  startBenchEnabledGuard: vi.fn<() => Promise<null>>(),
}));

vi.mock('../../session/guards', () => ({
  authGuard: guards.authGuard,
  startBenchEnabledGuard: guards.startBenchEnabledGuard,
}));

const { clientLoader } = await import('./start-bench');

describe("Start/Bench's loader", () => {
  const request = new Request('http://localhost/start-bench');
  const load = () => clientLoader({ request } as Route.ClientLoaderArgs);

  beforeEach(() => {
    guards.ran.length = 0;
    guards.authGuard.mockReset().mockImplementation(() => {
      guards.ran.push('authGuard');
      return Promise.resolve(null);
    });
    guards.startBenchEnabledGuard.mockReset().mockImplementation(() => {
      guards.ran.push('startBenchEnabledGuard');
      return Promise.resolve(null);
    });
  });

  it("runs Angular's two guards in its order: the sign-in, then the BFF's switch", async () => {
    await load();

    expect(guards.ran).toEqual(['authGuard', 'startBenchEnabledGuard']);
    expect(guards.authGuard).toHaveBeenCalledWith(request);
  });

  it('sends a visitor to sign in without asking whether the page is served', async () => {
    const login = new Response(null, { status: 302, headers: { Location: '/login' } });
    guards.authGuard.mockImplementation(() =>
      // A guard turns a navigation away by throwing React Router's redirect, a Response.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      Promise.reject(login),
    );

    await expect(load()).rejects.toBe(login);
    expect(guards.startBenchEnabledGuard).not.toHaveBeenCalled();
  });
});
