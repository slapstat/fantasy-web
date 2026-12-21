import type { Page, Request } from '@playwright/test';
import type { LeagueDraftResponse } from '../../src/app/api/models/league-draft-response';
import type { ProjectionResponse } from '../../src/app/api/models/projection-response';
import { PROJECTION_IDS } from '../mock-bff/fixtures/projections.ts';
import { expect, test } from '../support/mock.ts';

/**
 * Draft Mode following a Yahoo draft (`DRAFT_LEAGUE_SYNC_ENABLED`, the BFF's switch alone): a
 * board saved as following asks the league for its draft as it opens, then every 5 s while the
 * league's draft runs, and stops when the page is left. With the switch off the BFF answers the
 * league's draft with 404, and the page says so over the board and asks no more.
 *
 * Staged on the mock's draft under way, read back as following (`following: true`) the Yahoo
 * league its board came from, against a league draft still running: the mock's own is over, so
 * the first 100 of its picks are served as `IN_PROGRESS`. Timed on the real clock: the poll is a
 * timer.
 */
test.use({ signedInAs: 'user', league: true, fixedClock: false });

const { draft } = PROJECTION_IDS;
const LEAGUE_DRAFT = /\/api\/v1\/yahoo\/leagues\/[^/]+\/draft$/;
const PICKS_SO_FAR = 100;

/** The draft under way, read back as following its league's draft. */
async function openFollowing(page: Page): Promise<void> {
  await page.route(`**/api/v1/projections/${draft}`, async (route) => {
    if (route.request().method() !== 'GET') {
      return route.fallback();
    }
    const response = await route.fetch();
    const body = (await response.json()) as ProjectionResponse;
    // The draft's own league, linked to the Yahoo league its board was imported from.
    const draft = body.data.draft!;
    body.data.draft = {
      ...draft,
      following: true,
      settings: { ...draft.settings!, yahooSync: body.data.settings.yahooSync },
    };
    return route.fulfill({ response, json: body });
  });
}

/** Counts the page's asks for the league's draft from now on. */
function countLeagueDraftReads(page: Page): () => number {
  let reads = 0;
  page.on('request', (request: Request) => {
    if (request.method() === 'GET' && LEAGUE_DRAFT.test(new URL(request.url()).pathname)) {
      reads++;
    }
  });
  return () => reads;
}

test.afterEach(async ({ page }) => {
  // A read still on its way as the test ends is let go rather than failing the run.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a board saved as following asks every 5 s and stops once the page is left', async ({
  page,
}) => {
  await openFollowing(page);
  await page.route(LEAGUE_DRAFT, async (route) => {
    const response = await route.fetch();
    const league = (await response.json()) as LeagueDraftResponse;
    return route.fulfill({
      response,
      json: { ...league, status: 'IN_PROGRESS', picks: league.picks.slice(0, PICKS_SO_FAR) },
    });
  });
  const reads = countLeagueDraftReads(page);

  await page.goto(`/drafts/${draft}`);

  // The board's own picks are not the league's, so the page asks before putting the league's in.
  const replace = page.getByRole('dialog');
  await expect(replace.getByRole('heading')).toHaveText('Replace your picks with the Yahoo draft?');
  expect(reads()).toBe(1);
  await replace.getByRole('button', { name: 'Sync picks' }).click();

  const live = page.locator('.follow-live-line');
  await expect(live).toContainText('Live from');
  await expect(live).toContainText(`${PICKS_SO_FAR} of`);
  expect(reads()).toBe(1);
  // The first ask after the board is replaced comes 5 s on, then one every 5 s.
  await expect.poll(reads, { timeout: 7_000 }).toBe(2);
  await expect.poll(reads, { timeout: 7_000 }).toBe(3);

  await page.getByRole('link', { name: 'Exit Draft Mode' }).click();
  await expect(page).toHaveURL('/draft');
  const left = reads();
  await page.waitForTimeout(11_000);
  expect(reads()).toBe(left);
});

test('with following switched off at the BFF, the page says so and asks no more', async ({
  page,
}) => {
  await openFollowing(page);
  // What the BFF answers with DRAFT_LEAGUE_SYNC_ENABLED off.
  await page.route(LEAGUE_DRAFT, (route) =>
    route.fulfill({ status: 404, json: { status: 404, message: 'Not found' } }),
  );
  const reads = countLeagueDraftReads(page);

  await page.goto(`/drafts/${draft}`);

  await expect(page.locator('.follow-status--warn')).toHaveText(
    "Couldn't load the Yahoo draft. Picks aren't syncing; turn it back on in Settings.",
  );
  await expect(page.locator('.follow-live-line')).toHaveCount(0);
  // The board stays the user's to draft on by hand.
  await expect(page.getByRole('button', { name: 'Finish draft' })).toBeVisible();
  expect(reads()).toBe(1);
  await page.waitForTimeout(11_000);
  expect(reads()).toBe(1);
});
