import { type BrowserContext, type Page } from '@playwright/test';
import { expect, test } from '../support/mock.ts';

/**
 * The landing page's flows, beside what its specs hold: the one read of the player pool, the demo
 * editor's edits carried to the sign-up, a pool that cannot be read, and who is sent on from `/`.
 * The build serves one of two landing pages (NEW_LANDING_ENABLED); the lineup card is the new
 * one's alone, so its flow skips on the other. Written against Angular's page before it moved.
 */
const PENDING_KEY = 'slapstat.pending-projection';
const PLAYERS = '**/api/v1/players/*';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const demo = (page: Page) => page.locator('app-landing-demo');
const goalsWeight = (page: Page) => demo(page).getByRole('textbox', { name: 'Points per Goals' });
const rows = (page: Page) => demo(page).locator('tbody tr');

/** The reads of the pool, by their last segment: skaters and goalies are a request each. */
function poolReads(page: Page): string[] {
  const reads: string[] = [];
  page.on('request', (request) => {
    const half = /\/api\/v1\/players\/(skaters|goalies)$/.exec(request.url())?.[1];
    if (half && request.method() === 'GET') {
      reads.push(half);
    }
  });
  return reads;
}

const isNewLanding = async (page: Page) =>
  ((await heading(page).textContent()) ?? '').includes('Your best lineup');

test.describe('a visitor', () => {
  test('gets the page without the app header, on one read of the pool', async ({ page }) => {
    const reads = poolReads(page);
    await page.goto('/');

    await expect(goalsWeight(page)).toHaveValue('4.5');
    await expect(rows(page)).toHaveCount(50);
    await expect(demo(page).getByRole('button', { name: 'Show more' })).toHaveCount(0);
    await expect(page.locator('.app-header')).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    expect([...reads].sort((a, b) => a.localeCompare(b))).toEqual(['goalies', 'skaters']);
  });

  test('carries the demo to the sign-up, edits and all', async ({ page }) => {
    await page.goto('/');
    await expect(rows(page)).toHaveCount(50);
    await goalsWeight(page).fill('7');
    await rows(page).first().getByRole('textbox').first().fill('60');
    await demo(page).getByRole('button', { name: 'Category' }).click();

    await demo(page).getByRole('button', { name: 'Save projection' }).click();

    await expect(page).toHaveURL('/register');
    const stashed = JSON.parse(
      (await page.evaluate((key) => sessionStorage.getItem(key), PENDING_KEY)) ?? 'null',
    ) as { settings: Record<string, unknown>; players: { stats: unknown }[]; draft: unknown };
    expect(stashed.settings).toMatchObject({ scoringType: 'category' });
    expect((stashed.settings['statWeights'] as Record<string, number>)['goals']).toBe(7);
    expect(stashed.draft ?? null).toBeNull();
    // Every player goes along, not the fifty on screen.
    expect(stashed.players.length).toBeGreaterThan(50);
    expect(JSON.stringify(stashed.players)).toContain('"gp":60');

    // Back is the landing page again.
    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(rows(page)).toHaveCount(50);
  });

  test('sets the demo to 84 games from the GP column', async ({ page }) => {
    await page.goto('/');
    await expect(rows(page)).toHaveCount(50);
    await demo(page).getByRole('button', { name: 'Column settings for GP' }).click();
    await page.getByRole('button', { name: 'Set a full 84-game season' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Set to 84 games?' });
    await dialog.getByRole('button', { name: 'Set to 84 games' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(rows(page).first().getByRole('textbox').first()).toHaveValue('84');
  });

  test('says so when the pool cannot be read, and reads it again on request', async ({
    page,
    context,
  }) => {
    await failPool(context);
    await page.goto('/');
    await expect(demo(page).getByText("Couldn't load the demo")).toBeVisible({ timeout: 30_000 });

    await context.unroute(PLAYERS);
    await demo(page).getByRole('button', { name: 'Try again' }).click();

    await expect(rows(page)).toHaveCount(50);
    await expect(page.locator('app-error-state')).toHaveCount(0);
  });

  test('refills the lineup card as a weight changes', async ({ page }) => {
    await page.goto('/');
    await expect(rows(page)).toHaveCount(50);
    test.skip(!(await isNewLanding(page)), 'this build serves the classic landing page');
    const names = page.locator('app-landing-lineup .player-name');
    await expect(names).toHaveCount(7);
    const before = await names.allTextContents();

    for (const [label, weight] of [
      ['Goals', '0'],
      ['Assists', '0'],
      ['Hits', '30'],
    ]) {
      await page
        .locator('app-landing-lineup .weight', { hasText: label })
        .locator('input')
        .fill(weight);
    }

    await expect.poll(() => names.allTextContents()).not.toEqual(before);
    await page.locator('app-landing-lineup').getByRole('button', { name: 'Category' }).click();
    await expect(page.locator('app-landing-lineup')).toContainText('Z-score');
  });

  test('jumps to a section of the page without leaving it', async ({ page }) => {
    await page.goto('/');
    await expect(rows(page)).toHaveCount(50);
    test.skip(!(await isNewLanding(page)), 'this build serves the classic landing page');

    await page.getByRole('link', { name: 'Rank every player' }).click();

    await expect(page).toHaveURL('/#editor');
    await expect(page.locator('#editor')).toBeInViewport();
    await expect(heading(page)).toBeAttached();
  });

  test('meets a page that is not there, and goes home from it', async ({ page }) => {
    for (const address of ['/no-such-page', '/no/such/page/', '/drafts']) {
      await page.goto(address);
      await expect(page.getByRole('heading', { name: 'Page not found' }), address).toBeVisible();
    }
    await expect(page.locator('.app-header')).toBeVisible();

    await page.getByRole('link', { name: 'Go to the home page' }).click();

    await expect(page).toHaveURL('/');
    await expect(rows(page)).toHaveCount(50);
    await expect(page.locator('.app-header')).toHaveCount(0);
  });

  // Angular's `Location` drops `/index.html` from any address it is opened at.
  test('opens the page itself at its index.html', async ({ page }) => {
    await page.goto('/index.html');
    await expect(page).toHaveURL('/');
    await expect(rows(page)).toHaveCount(50);

    await page.goto('/register/index.html');
    await expect(page).toHaveURL('/register');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  });
});

async function failPool(context: BrowserContext): Promise<void> {
  await context.route(PLAYERS, (route) => route.fulfill({ status: 404, body: '{}' }));
}

test.describe('a signed-in reader', () => {
  test.use({ signedInAs: 'user' });

  test('is sent home from the landing page, which leaves no entry to go back to', async ({
    page,
  }) => {
    await page.goto('/privacy');
    const reads = poolReads(page);
    await page.goto('/');
    await expect(page).toHaveURL('/home');
    // The demo's pool is not read for a reader who never sees it.
    expect(reads).toEqual([]);

    await page.goBack();

    await expect(page).toHaveURL('/privacy');
  });

  test('is sent home by the logo, and Back is the page it was on', async ({ page }) => {
    await page.goto('/privacy');
    await page.getByRole('link', { name: 'SlapStat home' }).click();
    await expect(page).toHaveURL('/home');

    await page.goBack();

    await expect(page).toHaveURL('/privacy');
  });

  test('is offered the way home from a page that is not there', async ({ page }) => {
    await page.goto('/no-such-page');
    await page.getByRole('link', { name: 'Go to the home page' }).click();
    await expect(page).toHaveURL('/home');
  });
});
