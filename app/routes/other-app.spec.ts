// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/other-app';

vi.mock('../../src/app/shared/route-owners', () => ({
  isReactRoute: (pathname: string) => /^\/privacy\/?$/.test(pathname),
}));

const { clientLoader } = await import('./other-app');
const { notifications } = await import('../shared/toast/notifications');

/**
 * A browser on a React page, with a navigation under way to a URL with the fragment `hash`: a
 * link's (`PUSH`), Back or Forward (`POP`), a `replace`, or with `null` the document's first.
 */
function browserOn(
  pathname: string,
  hash = '',
  historyAction: 'PUSH' | 'POP' | 'REPLACE' | null = 'PUSH',
) {
  const location = {
    origin: 'http://localhost',
    pathname,
    hash: '',
    href: '',
    reload: vi.fn(),
    replace: vi.fn(),
  };
  const listeners: ((event: { persisted: boolean }) => void)[] = [];
  vi.stubGlobal('window', {
    location,
    addEventListener: (type: string, listener: (event: { persisted: boolean }) => void) => {
      if (type === 'pageshow') {
        listeners.push(listener);
      }
    },
    removeEventListener: vi.fn(),
    __reactRouterDataRouter: {
      state: {
        initialized: historyAction !== null,
        navigation: { historyAction: historyAction ?? undefined, location: { hash } },
      },
    },
  });
  const pageshow = (persisted: boolean) => listeners.forEach((listener) => listener({ persisted }));
  return { location, pageshow };
}

const load = (url: string) =>
  clientLoader({ request: new Request(url) } as unknown as Route.ClientLoaderArgs);

describe('a URL React has no page for', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is loaded as a page of its own, query and fragment kept, before the router commits it', async () => {
    const { location } = browserOn('/privacy', '#refunds');

    const pending = load('http://localhost/terms?from=privacy');

    expect(location.href).toBe('http://localhost/terms?from=privacy#refunds');
    expect(await Promise.race([pending, Promise.resolve('still waiting')])).toBe('still waiting');
  });

  /** A React page that says something on its way to an Angular one: what a page load would drop. */
  it('takes the toasts on screen along to the page Angular serves', () => {
    const { location } = browserOn('/projections');
    const carryOver = vi.spyOn(notifications, 'carryOver').mockImplementation(() => {
      expect(location.href).toBe('');
    });

    void load('http://localhost/projections/p1');

    expect(carryOver).toHaveBeenCalledTimes(1);
    expect(location.href).toBe('http://localhost/projections/p1');
    carryOver.mockRestore();
  });

  it('is not one nginx gives React: a missing page there is a 404, never a load that loops', () => {
    const { location } = browserOn('/terms');

    expect(() => load('http://localhost/privacy/')).toThrow();
    expect(location.href).toBe('');
  });

  it('is not the URL this document was loaded for, which would come straight back', () => {
    const { location } = browserOn('/drafts/abc');

    expect(() => load('http://localhost/drafts/abc')).toThrow();
    expect(location.href).toBe('');
  });

  it.each(['http://localhost//evil.example/x', 'http://localhost/.//evil.example/x'])(
    'never leaves this site for a path that reads as another host: %s',
    (url) => {
      const { location } = browserOn('/privacy');

      void load(url);

      expect(new URL(location.href).host).toBe('localhost');
    },
  );

  it.each([
    [true, 1],
    [false, 0],
  ])(
    'starts afresh when the browser restores the page it left (restored: %s), rather than wait on that load',
    (persisted, reloads) => {
      const { location, pageshow } = browserOn('/privacy');

      void load('http://localhost/terms');
      pageshow(persisted);

      expect(location.reload).toHaveBeenCalledTimes(reloads);
    },
  );

  // Angular's guards replace the entry there too, so a redirect from React's guard to an Angular
  // page leaves no entry for Back to bounce off (e2e/characterization/session.e2e.ts).
  it.each([
    ['the first page', null],
    ['Back or Forward', 'POP'],
    ['a replace', 'REPLACE'],
  ] as const)("takes the current entry's place for %s", (_label, historyAction) => {
    const { location } = browserOn('/admin', '', historyAction);

    void load('http://localhost/projections');

    expect(location.replace).toHaveBeenCalledWith('http://localhost/projections');
    expect(location.href).toBe('');
  });

  it("adds an entry for a link's navigation", () => {
    const { location } = browserOn('/privacy', '', 'PUSH');

    void load('http://localhost/projections');

    expect(location.href).toBe('http://localhost/projections');
    expect(location.replace).not.toHaveBeenCalled();
  });
});
