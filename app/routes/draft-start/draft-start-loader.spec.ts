import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/draft-start';

// What Angular's route table held for `/draft`: signed in, and nothing else. The
// guard itself is held by app/session/guards.spec.ts.

const guards = vi.hoisted(() => ({
  authGuard: vi.fn<(request: Request) => Promise<null>>(),
}));

vi.mock('../../session/guards', () => ({ authGuard: guards.authGuard }));

const { clientLoader } = await import('./draft-start');

describe("The draft picker's loader", () => {
  const request = new Request('http://localhost/draft?start=model');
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
