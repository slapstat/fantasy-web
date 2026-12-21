import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/role-changes';

// What Angular's app.routes.spec.ts held for `/role-changes` before the page moved: both guards,
// the sign-in first, then the BFF's switch. Each guard is held by app/session/guards.spec.ts.

const guards = vi.hoisted(() => ({
  ran: [] as string[],
  authGuard: vi.fn<(request: Request) => Promise<null>>(),
  roleChangesEnabledGuard: vi.fn<() => Promise<null>>(),
}));

vi.mock('../../session/guards', () => ({
  authGuard: guards.authGuard,
  roleChangesEnabledGuard: guards.roleChangesEnabledGuard,
}));

const { clientLoader } = await import('./role-changes');

describe("Role Changes' loader", () => {
  const request = new Request('http://localhost/role-changes');
  const load = () => clientLoader({ request } as Route.ClientLoaderArgs);

  beforeEach(() => {
    guards.ran.length = 0;
    guards.authGuard.mockReset().mockImplementation(() => {
      guards.ran.push('authGuard');
      return Promise.resolve(null);
    });
    guards.roleChangesEnabledGuard.mockReset().mockImplementation(() => {
      guards.ran.push('roleChangesEnabledGuard');
      return Promise.resolve(null);
    });
  });

  it("runs Angular's two guards in its order: the sign-in, then the BFF's switch", async () => {
    await load();

    expect(guards.ran).toEqual(['authGuard', 'roleChangesEnabledGuard']);
    expect(guards.authGuard).toHaveBeenCalledWith(request);
  });

  it('sends a visitor to sign in without asking whether the page is served', async () => {
    const login = new Response(null, { status: 302, headers: { Location: '/login' } });
    guards.authGuard.mockImplementation(() => Promise.reject(login));

    await expect(load()).rejects.toBe(login);
    expect(guards.roleChangesEnabledGuard).not.toHaveBeenCalled();
  });
});
