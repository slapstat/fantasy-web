import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/draft-analysis';

// Angular's route table for `/draft-analysis` (`canActivate: [authGuard,
// draftAnalysisEnabledGuard]`, which its app.routes.spec.ts never held): both guards, the sign-in
// first, then the BFF's switch. Each guard is held by app/session/guards.spec.ts.

const guards = vi.hoisted(() => ({
  ran: [] as string[],
  authGuard: vi.fn<(request: Request) => Promise<null>>(),
  draftAnalysisEnabledGuard: vi.fn<() => Promise<null>>(),
}));

vi.mock('../../session/guards', () => ({
  authGuard: guards.authGuard,
  draftAnalysisEnabledGuard: guards.draftAnalysisEnabledGuard,
}));

const { clientLoader } = await import('./draft-analysis');

describe("Draft Analysis' loader", () => {
  const request = new Request('http://localhost/draft-analysis');
  const load = () => clientLoader({ request } as Route.ClientLoaderArgs);

  beforeEach(() => {
    guards.ran.length = 0;
    guards.authGuard.mockReset().mockImplementation(() => {
      guards.ran.push('authGuard');
      return Promise.resolve(null);
    });
    guards.draftAnalysisEnabledGuard.mockReset().mockImplementation(() => {
      guards.ran.push('draftAnalysisEnabledGuard');
      return Promise.resolve(null);
    });
  });

  it("runs Angular's two guards in its order: the sign-in, then the BFF's switch", async () => {
    await load();

    expect(guards.ran).toEqual(['authGuard', 'draftAnalysisEnabledGuard']);
    expect(guards.authGuard).toHaveBeenCalledWith(request);
  });

  it('sends a visitor to sign in without asking whether the page is served', async () => {
    const login = new Response(null, { status: 302, headers: { Location: '/login' } });
    guards.authGuard.mockRejectedValue(login);

    await expect(load()).rejects.toBe(login);
    expect(guards.draftAnalysisEnabledGuard).not.toHaveBeenCalled();
  });
});
