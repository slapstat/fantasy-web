import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '../support/mock.ts';
import { SHARE_TOKEN } from '../mock-bff/fixtures/projections.ts';

/**
 * A tab left open across a deploy asks for chunks the new build no longer has. The router's
 * error handler (`shared/navigation-error.ts`) reloads once, marked in session storage so a
 * build that is broken rather than stale cannot loop, and says so instead the second time; any
 * navigation that completes clears the mark.
 *
 * Staged here by answering 404, as nginx does, for every script a first visit to another page
 * did not fetch: the next page's own chunk fails, on the first try and after the reload alike.
 */
const RELOADED_KEY = 'slapstat_reloaded_for_stale_build';

test.use({ signedInAs: 'user' });

/** Fails every script `visit` did not load, from now on. */
async function loseChunksBeyond(page: Page, context: BrowserContext, visit: string): Promise<void> {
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
    (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' }),
  );
}

const mark = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), RELOADED_KEY);

test('a page whose chunk is gone reloads once, then says so', async ({ page, context }) => {
  await loseChunksBeyond(page, context, '/no-such-page');
  // Counted by document requests: the reload cuts the first load short, before its load event.
  let loads = 0;
  page.on('request', (request) => {
    if (request.resourceType() === 'document') {
      loads++;
    }
  });

  // A page Angular serves, whose chunk the not-found page did not load: a share link, once the
  // editor and Draft Mode are React's.
  await page.goto(`/s/${SHARE_TOKEN}`);
  await expect(
    page.getByText("Couldn't load that page. Please refresh and try again."),
  ).toBeVisible();
  // The visit itself and one reload, no more.
  expect(loads).toBe(2);
  // The failed first navigation puts the address back to the router's empty tree: the reader is
  // left on `/`, with nothing drawn under the header and the message above.
  await expect(page).toHaveURL('/');
  expect(await mark(page)).toBe('1');
  await expect(page.locator('.shared-title')).toHaveCount(0);

  await page.waitForTimeout(1_500);
  expect(loads).toBe(2);
});

test.describe('signed out', () => {
  // What stays Angular's once Draft Mode and the editor are React's: the landing page and the
  // not-found page, whose one link goes to the other. Signed out, so `/` stays the landing page.
  test.use({ signedInAs: null });

  test('a link to a page whose chunk is gone reloads the page it was clicked on', async ({
    page,
    context,
  }) => {
    await loseChunksBeyond(page, context, '/no-such-page');
    const home = page.getByRole('link', { name: 'Go to the home page' });
    await expect(home).toBeVisible();
    let loads = 0;
    page.on('request', (request) => {
      if (request.resourceType() === 'document') {
        loads++;
      }
    });

    await home.click();
    await expect.poll(() => loads).toBe(1);
    // The address never moved, so the reload is of the not-found page, which loads: its
    // navigation completes and clears the mark, and a second click reloads again rather than
    // saying anything.
    await expect(page).toHaveURL('/no-such-page');
    await expect(home).toBeVisible();
    expect(await mark(page)).toBeNull();

    await home.click();
    await expect.poll(() => loads).toBe(2);
    await expect(page).toHaveURL('/no-such-page');
  });
});
