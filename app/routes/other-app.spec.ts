// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Route } from './+types/other-app';

vi.mock('../../src/app/shared/route-owners', () => ({
  isReactRoute: (pathname: string) => /^\/privacy\/?$/.test(pathname),
}));

const { clientLoader } = await import('./other-app');

/**
 * A browser on a React page, with a navigation under way to a URL with the fragment `hash`: a link
 * followed (`PUSH`), unless `historyAction` says the navigation takes the current entry's place.
 */
function browserOn(pathname: string, hash = '', historyAction = 'PUSH') {
  const location = {
    origin: 'http://localhost',
    pathname,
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
      state: { initialized: true, navigation: { historyAction, location: { hash } } },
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

  /** As Angular's router replaces the entry when a guard turns the first navigation away. */
  it('takes the current entry for a navigation that was to replace it', async () => {
    const { location } = browserOn('/home', '', 'REPLACE');

    const pending = load('http://localhost/login?returnUrl=%2Fhome');

    expect(location.replace).toHaveBeenCalledWith('http://localhost/login?returnUrl=%2Fhome');
    expect(location.href).toBe('');
    expect(await Promise.race([pending, Promise.resolve('still waiting')])).toBe('still waiting');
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
});
