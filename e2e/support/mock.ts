import { expect, test as base, type BrowserContext } from '@playwright/test';
import { FIXED_NOW } from '../mock-bff/clock.ts';
import { localStorageFor, persona, type Persona, type PersonaKind } from '../mock-bff/personas.ts';

/** The web under test: a production-like build (`npm run e2e:serve-web`) or `npm start`. */
export const WEB_URL = process.env['E2E_WEB_URL'] ?? 'http://localhost:4200';
/** The mock BFF; the build under test must have been pointed at it. */
export const MOCK_PORT = Number(process.env['MOCK_BFF_PORT'] ?? 8080);
export const MOCK_URL = `http://localhost:${MOCK_PORT}`;

const WEB_ORIGIN = new URL(WEB_URL).origin;

/** What `storageState` takes: local storage only, no cookies. */
export interface StorageState {
  cookies: never[];
  origins: { origin: string; localStorage: { name: string; value: string }[] }[];
}

/** A browser that has declined analytics and holds nothing else: a visitor, signed out. */
export function signedOutState(): StorageState {
  return {
    cookies: [],
    origins: [
      { origin: WEB_ORIGIN, localStorage: [{ name: 'slapstat_analytics_consent', value: '0' }] },
    ],
  };
}

/** A browser signed in as `who`, the session a sign-in would have left in local storage. */
export function signedInState(who: Persona, options: { league?: boolean } = {}): StorageState {
  return {
    cookies: [],
    origins: [{ origin: WEB_ORIGIN, localStorage: localStorageFor(who, options) }],
  };
}

/** A crest for every club, the same on every run, so a page's logos are drawn and drawn alike. */
const CREST =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  '<circle cx="16" cy="16" r="14" fill="#9aa4b2"/></svg>';

/**
 * Nothing leaves this machine. The NHL's crests get the placeholder above; everything else off
 * it (Google Fonts, Google's sign-in, an analytics or error-reporting host a build might name) is
 * refused, so a page renders in its fallback font and the same way on every run.
 */
export async function keepRunsLocal(context: BrowserContext): Promise<void> {
  await context.route(
    (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
    (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === 'assets.nhle.com') {
        return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: CREST });
      }
      return route.abort('blockedbyclient');
    },
  );
}

/** Forgets what `who` has written and asked, so the test starts from the fixtures' boards. */
export async function resetAccount(who: Persona): Promise<void> {
  const response = await fetch(`${MOCK_URL}/__mock/reset?sub=${encodeURIComponent(who.sub)}`, {
    method: 'POST',
  });
  expect(response.ok, `the mock BFF at ${MOCK_URL} did not answer its reset`).toBe(true);
}

interface Options {
  /** Who the browser is signed in as; `null` is a visitor. */
  signedInAs: PersonaKind | null;
  /** Whether a league is remembered (`slapstat.league`), so league pages show their data. */
  league: boolean;
  /** Date fixed at the fixtures' instant (timers still run, so debounces and polls behave). */
  fixedClock: boolean;
}

interface Fixtures {
  /**
   * The account the browser is signed in as: one of its own per test, project and repeat
   * (`e2e-<kind>-<project>-<test>[-repeat-<n>]`), whose writes and requests the mock forgets
   * before the test,
   * so tests running side by side never see each other's, and every run starts from the
   * fixtures' boards.
   */
  who: Persona | null;
}

/** `[A-Za-z0-9_-]` only, as the mock's account ids allow. */
function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Playwright's `test`, signed in as `signedInAs` (an account of the test's own), local-only and
 * with the clock fixed.
 */
export const test = base.extend<Options & Fixtures>({
  signedInAs: [null, { option: true }],
  league: [false, { option: true }],
  fixedClock: [true, { option: true }],
  who: async ({ signedInAs }, use, testInfo) => {
    if (!signedInAs) {
      await use(null);
      return;
    }
    // A repeat (`--repeat-each`) gets an account of its own too: repeats of one test run side by
    // side, and on one account each would reset the other's boards and count the other's saves.
    const parts = [testInfo.project.name, ...testInfo.titlePath.slice(1)];
    if (testInfo.repeatEachIndex) {
      parts.push(`repeat ${testInfo.repeatEachIndex}`);
    }
    const who = persona(signedInAs, slug(parts.join(' ')));
    await resetAccount(who);
    await use(who);
  },
  storageState: async ({ who, league }, use) => {
    await use(who ? signedInState(who, { league }) : signedOutState());
  },
  context: async ({ context }, use) => {
    await keepRunsLocal(context);
    await use(context);
  },
  page: async ({ page, fixedClock }, use) => {
    if (fixedClock) {
      await page.clock.setFixedTime(FIXED_NOW);
    }
    await use(page);
    // A request still out when the test ends is let go, with whatever its handler throws: a test
    // that answers a read itself (`route.fetch()`, then the response read and changed) can end
    // while the page, sent somewhere new, reads again, and the handler then reads a response the
    // closing context has disposed ("Response has been disposed"), which failed the run.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  },
});

export { expect };

export interface MockRequestRecord {
  method: string;
  path: string;
  query: string;
  status: number;
  body: unknown;
}

/** What the mock was asked by one account, oldest first, for a flow that checks a write. */
export async function requestsOf(who: Persona): Promise<MockRequestRecord[]> {
  const response = await fetch(`${MOCK_URL}/__mock/requests?sub=${encodeURIComponent(who.sub)}`);
  return (await response.json()) as MockRequestRecord[];
}
