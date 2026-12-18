import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PersonaKind } from '../mock-bff/personas.ts';
import { expect, test } from '../support/mock.ts';
import { settled } from '../support/page.ts';
import { DEFAULT_TITLE, PARITY_ROUTES } from './routes.ts';

/**
 * Page by page, in every session: the title, the accessibility tree and a full-page screenshot,
 * each compared with a baseline taken from the build before the change
 * (docs/REACT-MIGRATION.md, "The e2e suite").
 *
 * The sessions: a visitor; a free account that has not picked a league yet, so every page that
 * asks for one shows its picker; a Premium account and an admin, both with a league remembered,
 * so the same pages show their data. Each test signs in as an account of its own whose writes
 * the mock forgets first (support/mock.ts), so a page that writes on arrival, as starting a draft
 * does, reads the same on every run.
 */
const SESSIONS: readonly ('signed-out' | PersonaKind)[] = [
  'signed-out',
  'user',
  'premium',
  'admin',
];

for (const session of SESSIONS) {
  test.describe(session, () => {
    test.use({
      signedInAs: session === 'signed-out' ? null : session,
      league: session === 'premium' || session === 'admin',
    });

    for (const route of PARITY_ROUTES) {
      test(route.name, async ({ page }) => {
        await page.goto(route.path);
        await settled(page);
        await expect(page).toHaveTitle(route.title ?? DEFAULT_TITLE);
        // The page has settled, so the tree is read at once. A longer wait buys nothing, and
        // taking baselines (`--update-snapshots`) would sit through all of it on every page.
        await expect(page.locator('body')).toMatchAriaSnapshot({
          name: `${session}-${route.name}.aria.yml`,
          timeout: 1_000,
        });
        await expect(page).toHaveScreenshot(`${session}-${route.name}.png`, { fullPage: true });
      });
    }
  });
}

/**
 * Every path in the route table has a line in routes.ts. Read once, by the desktop project: a
 * route the parity run does not visit is a route no wave is measured on.
 */
test('every route in app.routes.ts is visited', async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'parity-desktop', 'the route table is read once');
  const table = readFileSync(join(testInfo.project.testDir, '..', 'src/app/app.routes.ts'), 'utf8');
  // A route React serves is a `servedByReact('…')` stub there, still a route of the table.
  const paths = [...table.matchAll(/^\s+(?:path: |servedByReact\()'([^']*)'/gm)].map(
    (match) => match[1],
  );
  expect(paths.length).toBeGreaterThan(30);
  const visited = PARITY_ROUTES.map((route) => new URL(route.path, 'http://x').pathname);
  const unvisited = paths.filter((path) => {
    if (path === '**') {
      return !visited.includes('/no-such-page');
    }
    const pattern = new RegExp(`^/${path.replace(/:[^/]+/g, '[^/]+')}$`);
    return !visited.some((pathname) => pattern.test(pathname));
  });
  expect(unvisited).toEqual([]);
});
