import type { BrowserContext, Page } from '@playwright/test';
import { PROJECTION_IDS } from '../mock-bff/fixtures/projections.ts';
import { expect, test } from '../support/mock.ts';

/**
 * A page whose code fails as it starts (a broken build rather than a stale one, whose one reload
 * `stale-build.e2e.ts` pins) cannot be opened. Angular's router says so in a toast and stays on
 * the page the link was on (`shared/navigation-error.ts`); React's does the same through its route
 * module guard (`app/coexistence/stale-build-guard.ts`), and tries the page again on the next
 * click. Only a document's first page, which has nothing to stay on, ends on React's error page.
 *
 * Staged by answering every script a first visit to another page did not fetch with one that
 * throws as it runs.
 */
const FAILED = "Couldn't open that page. Please try again.";

test.use({ signedInAs: 'user' });

/** The projection editor, on a board of the reader's own. */
const EDITOR = `/projections/${PROJECTION_IDS.own}`;

/** Breaks every script `visit` did not load, from now on. */
async function breakChunksBeyond(
  page: Page,
  context: BrowserContext,
  visit: string,
): Promise<void> {
  const fetched = new Set<string>();
  const seen = (request: import('@playwright/test').Request) => {
    if (request.resourceType() === 'script') {
      fetched.add(request.url());
    }
  };
  page.on('request', seen);
  await page.goto(visit);
  await page.waitForLoadState('networkidle');
  page.off('request', seen);
  await context.route(
    (url) => url.pathname.endsWith('.js') && !fetched.has(url.href),
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/javascript',
        body: "throw new Error('a page that is broken');",
      }),
  );
}

/** Counts the documents the tab loads from now on: a reload would be one. */
function countLoads(page: Page): () => number {
  let loads = 0;
  page.on('request', (request) => {
    if (request.resourceType() === 'document') {
      loads++;
    }
  });
  return () => loads;
}

test('Angular: a link to a page that fails says so and stays where it was', async ({
  page,
  context,
}) => {
  // A page Angular serves, with a link to another of its pages: the projection editor's to Draft
  // Mode. (Power Rankings, the header's, is React's since wave 6b, and the draft picker, which
  // linked to the new-projection page, since wave 11a.)
  await breakChunksBeyond(page, context, EDITOR);
  const draftMode = page.locator('a.draft-mode-link');
  await expect(draftMode).toBeVisible();
  const loads = countLoads(page);

  await draftMode.click();

  await expect(page.getByText(FAILED)).toBeVisible();
  await expect(page).toHaveURL(EDITOR);
  await expect(draftMode).toBeVisible();
  expect(loads()).toBe(0);
});

test('React: a link to a page that fails says so, stays where it was, and tries again', async ({
  page,
  context,
}) => {
  await breakChunksBeyond(page, context, '/privacy');
  const heading = page.getByRole('heading', { name: 'Privacy policy' });
  await expect(heading).toBeVisible();
  const entries = await page.evaluate(() => history.length);
  const loads = countLoads(page);
  let tries = 0;
  page.on('request', (request) => {
    if (request.resourceType() === 'script' && request.url().includes('/react-assets/terms')) {
      tries++;
    }
  });
  const terms = page.locator('footer').getByRole('link', { name: 'Terms', exact: true });

  await terms.click();

  await expect(page.getByText(FAILED)).toBeVisible();
  await expect(page).toHaveURL('/privacy');
  await expect(heading).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(entries);

  await terms.click();

  await expect(page.getByText(FAILED)).toHaveCount(2);
  await expect(page).toHaveURL('/privacy');
  await expect(heading).toBeVisible();
  expect(tries).toBeGreaterThanOrEqual(1);
  expect(loads()).toBe(0);
});

test("React: the document's first page failing shows the error page at its address", async ({
  page,
  context,
}) => {
  await breakChunksBeyond(page, context, '/privacy');

  await page.goto('/feedback');

  await expect(page.locator('main [role="alert"]')).toHaveText(FAILED);
  await expect(page).toHaveURL('/feedback');
});
