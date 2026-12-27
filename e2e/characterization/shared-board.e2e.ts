import type { Page } from '@playwright/test';
import { SHARE_TOKEN } from '../mock-bff/fixtures/projections.ts';
import { MOCK_PASSWORD, persona } from '../mock-bff/personas.ts';
import { expect, requestsOf, resetAccount, test } from '../support/mock.ts';

/**
 * A shared board (`/s/:token`, wave 10b of docs/REACT-MIGRATION.md): what each of its three
 * presses comes to, signed in and signed out, and how its table is read. Taken from Angular's
 * build first, and held unchanged against React's.
 */
const BOARD = `/s/${SHARE_TOKEN}`;
const PENDING_KEY = 'shared_copy_intent';

const copy = (page: Page) => page.getByTestId('copy-board');
const draft = (page: Page) => page.getByTestId('draft-board');
const follow = (page: Page) => page.getByTestId('follow-board');
const title = (page: Page) => page.getByRole('heading', { name: 'Shared rankings' });
const count = (page: Page) => page.locator('.result-count');
const firstRow = (page: Page) => page.locator('tr[app-player-row]').first();
const pending = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), PENDING_KEY);

test.describe('signed out', () => {
  test('a press on Create copy is carried through sign-in and opens the copy to be renamed', async ({
    page,
  }) => {
    const who = persona('user', 'shared-board-carried-copy');
    await resetAccount(who);
    await page.goto(BOARD);
    await expect(title(page)).toBeVisible();
    await expect(page.getByTestId('cta-login')).toHaveAttribute(
      'href',
      `/login?returnUrl=%2Fs%2F${SHARE_TOKEN}`,
    );

    await copy(page).click();
    await expect(page).toHaveURL(`/register?returnUrl=%2Fs%2F${SHARE_TOKEN}&reason=shared-board`);
    expect(JSON.parse((await pending(page)) ?? 'null')).toMatchObject({
      token: SHARE_TOKEN,
      action: 'projection',
    });

    await page.getByRole('main').getByRole('link', { name: 'Sign in' }).click();
    // The sign-up form stays until the sign-in page's code is there, and its fields have the same
    // names.
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.getByLabel('Email').fill(who.email);
    await page.getByLabel('Password', { exact: true }).fill(MOCK_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page).toHaveURL(/\/projections\/[0-9a-f-]+$/);
    // The editor opens on its rename, since the name the server chose is not the reader's.
    await expect(page.locator('.rename-input')).toHaveValue(/Shared rankings/);
    expect(await pending(page)).toBeNull();
    const copies = (await requestsOf(who)).filter((asked) => asked.path.endsWith('/copies'));
    expect(copies).toHaveLength(1);
    expect(copies[0].body).toMatchObject({ token: SHARE_TOKEN });
    expect((copies[0].body as { seenUpdatedAt?: string }).seenUpdatedAt).toBeTruthy();
  });

  test('Back from the account form returns to the board, and nothing is copied', async ({
    page,
  }) => {
    await page.goto(BOARD);
    await draft(page).click();
    await expect(page).toHaveURL(/\/register\?/);
    await page.goBack();
    await expect(page).toHaveURL(BOARD);
    await expect(title(page)).toBeVisible();
    await expect(draft(page)).toBeEnabled();
  });

  test('a link that is not active says so', async ({ page }) => {
    await page.goto('/s/nosuchshare1');
    await expect(page.getByRole('heading', { name: "This link isn't active" })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Make your own projection' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  test('the table sorts, narrows and pages in the browser', async ({ page }) => {
    let reads = 0;
    page.on('request', (request) => {
      if (request.method() === 'GET' && request.url().endsWith(`/shared/${SHARE_TOKEN}`)) {
        reads++;
      }
    });
    await page.goto(BOARD);
    await expect(count(page)).toHaveText('Showing 50 of 100');
    await expect(page.getByRole('button', { name: 'Show less' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Show all 100' }).click();
    await expect(count(page)).toHaveText('Showing 100 of 100');
    await page.getByRole('button', { name: 'Show less' }).click();
    await expect(count(page)).toHaveText('Showing 50 of 100');
    // The rows it dropped sat above the footer, which stays in the window.
    await expect(page.locator('.table-footer')).toBeInViewport();

    await page.evaluate(() => window.scrollTo(0, 0));
    // The published order, then by name: places counted anew with the board's rank in brackets.
    await expect(firstRow(page).locator('.col-rank')).toHaveText('1');
    await page.locator('th.col-name').first().click();
    await expect(firstRow(page).locator('.col-rank')).toHaveText(/^\s*1 \(\d+\)\s*$/);

    // Sorted by a goalie's stat, then narrowed to skaters: the column goes, and the sort with it.
    await page.getByRole('button', { name: 'Wins', exact: true }).click();
    await page.getByLabel('Position', { exact: true }).selectOption('C');
    await expect(page.getByRole('button', { name: 'Wins', exact: true })).toHaveCount(0);
    await expect(page.locator('th.summary-pts-col').first()).toHaveClass(/\bsorted\b/);

    await page.getByLabel('Position', { exact: true }).selectOption('ALL');
    // None of the mock's rookies made the board's top hundred: no rows, and no count under them.
    await page.getByLabel('Rookies only').check();
    await expect(page.locator('tr[app-player-row]')).toHaveCount(0);
    await expect(count(page)).toHaveCount(0);
    await page.getByLabel('Rookies only').uncheck();
    await expect(count(page)).toHaveText('Showing 50 of 100');
    expect(reads).toBe(1);
  });
});

test.describe('signed in', () => {
  test.use({ signedInAs: 'user' });

  test('Create copy opens the editor in the app, and Back returns to the board', async ({
    page,
  }) => {
    await page.goto(BOARD);
    await copy(page).click();
    await expect(page).toHaveURL(/\/projections\/[0-9a-f-]+$/);
    await expect(page.locator('.rename-input')).toHaveValue(/Shared rankings/);
    await page.goBack();
    await expect(page).toHaveURL(BOARD);
    await expect(title(page)).toBeVisible();
  });

  test('Draft Mode copies the board and opens the setup of a draft against it', async ({
    page,
    who,
  }) => {
    await page.goto(BOARD);
    await draft(page).click();
    await expect(page).toHaveURL(/\/draft(s|\/new\/board)\/[0-9a-f-]+$/);
    const asked = await requestsOf(who!);
    expect(asked.filter((each) => each.path.endsWith('/copies'))).toHaveLength(1);
  });

  // The mock's account follows this link already, so the page opens on Unfollow.
  test('a follow is found on the way in, undone, and held across a reload once made again', async ({
    page,
  }) => {
    await page.goto(BOARD);
    await expect(follow(page)).toHaveText('Unfollow');
    await follow(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Removed from My Projections.')).toBeVisible();
    await expect(follow(page)).toHaveText('Follow');
    // Where the keyboard goes on from once the button under it was swapped for the other.
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toHaveAttribute('data-testid', 'follow-board');

    await follow(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Added to My Projections.')).toBeVisible();
    await expect(page).toHaveURL(BOARD);
    await page.reload();
    await expect(follow(page)).toHaveText('Unfollow');
  });

  test('a board its author changed is read again, and nothing is copied', async ({ page }) => {
    await page.route('**/api/v1/projections/copies', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 412,
            headers: { 'Access-Control-Allow-Origin': '*' },
            contentType: 'application/json',
            body: '{}',
          })
        : route.fallback(),
    );
    let reads = 0;
    page.on('request', (request) => {
      if (request.method() === 'GET' && request.url().endsWith(`/shared/${SHARE_TOKEN}`)) {
        reads++;
      }
    });
    await page.goto(BOARD);
    await expect(title(page)).toBeVisible();
    expect(reads).toBe(1);

    await copy(page).click();
    await expect(page.locator('.board-changed')).toContainText('Nothing was copied.');
    await expect.poll(() => reads).toBe(2);
    await expect(page).toHaveURL(BOARD);
    await expect(copy(page)).toBeEnabled();
  });
});
