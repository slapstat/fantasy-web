import type { Page } from '@playwright/test';
import { expect, test } from '../support/mock.ts';

/**
 * The pages the BFF switches on and off (wave 6b of docs/REACT-MIGRATION.md): where its features
 * answer says a page is off, the page's address leads home, as each one's guard does in both apps.
 * The mock BFF switches every page on, so each case answers the features read itself, with the
 * page's flag off and the rest as the mock gives them. A signed-in reader sent to `/` goes on to
 * `/home`, as the landing page's guard sends one.
 */

/** Answers every features read from now on as the mock does, but with `flag` off. */
async function switchOff(page: Page, flag: string): Promise<void> {
  await page.route(/\/api\/v1\/features$/, async (route) => {
    const response = await route.fetch();
    const features = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...features, [flag]: false } });
  });
}

const SWITCHED: readonly { path: string; flag: string; heading: string }[] = [
  { path: '/role-changes', flag: 'roleChanges', heading: 'Role Changes' },
  { path: '/start-bench', flag: 'startBench', heading: 'Start/Bench' },
  { path: '/draft-analysis', flag: 'draftAnalysis', heading: 'Draft Analysis' },
];

test.describe('signed in', () => {
  test.use({ signedInAs: 'user' });

  for (const { path, flag, heading } of SWITCHED) {
    test(`${path} leads home where the BFF switches it off`, async ({ page }) => {
      await switchOff(page, flag);

      await page.goto(path);

      await expect(page).toHaveURL('/home');
      await expect(page.getByRole('heading', { name: heading, exact: true })).toHaveCount(0);
    });
  }
});
