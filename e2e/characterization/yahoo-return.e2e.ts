import { expect, requestsOf, test } from '../support/mock.ts';

/**
 * Coming back from Yahoo's consent page. Yahoo sends the browser to `/?yahoo=…`, and the landing
 * page's guard (`landingRedirectGuard`) claims the link code in the fragment and moves on. The
 * landing page is the first page the move to React ports, so this is what it inherits.
 */
const RETURN_KEY = 'slapstat.yahoo-connect-return';

test.describe('a signed-in account', () => {
  test.use({ signedInAs: 'user' });

  test('confirm with a good link code claims it and lands on /home?yahoo=connected', async ({
    page,
    who,
  }) => {
    await page.goto('/?yahoo=confirm#link=mock-link-code');
    await expect(page).toHaveURL('/home?yahoo=connected');
    const claims = (await requestsOf(who!)).filter((r) => r.path.endsWith('/connect/complete'));
    expect(
      claims.map(({ method, path, status, body }) => ({ method, path, status, body })),
    ).toEqual([
      {
        method: 'POST',
        path: '/api/v1/yahoo/connect/complete',
        status: 200,
        body: { code: 'mock-link-code' },
      },
    ]);
  });

  test('confirm goes back to the page the connect started from', async ({ page }) => {
    await page.goto('/privacy');
    await page.evaluate(
      (key) => sessionStorage.setItem(key, '/streamer-planner?week=2'),
      RETURN_KEY,
    );
    await page.goto('/?yahoo=confirm#link=mock-link-code');
    // The remembered page is used as it was stored: no `yahoo=connected` added to it.
    await expect(page).toHaveURL('/streamer-planner?week=2');
    expect(await page.evaluate((key) => sessionStorage.getItem(key), RETURN_KEY)).toBeNull();
  });

  test('confirm reopens the import dialog on the page it started from, once', async ({ page }) => {
    // Who's Hot opens the dialog a Yahoo connect started from when the consent brings the reader
    // back (`YahooConnectReturnService.returnedTo`). The landing page hands the page back in memory
    // when both are Angular's; once Who's Hot is React's the hand-back crosses a page load.
    await page.goto('/privacy');
    await page.evaluate((key) => sessionStorage.setItem(key, '/whos-hot'), RETURN_KEY);
    await page.goto('/?yahoo=confirm#link=mock-link-code');
    await expect(page).toHaveURL('/whos-hot');
    const dialog = page.getByRole('dialog', { name: 'Import league settings' });
    await expect(dialog).toBeVisible();

    // Only the return opens it: the same page loaded again starts closed.
    await page.reload();
    await expect(page.getByRole('heading', { name: "Who's Hot", level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sync league' })).toBeVisible();
    await expect(dialog).toHaveCount(0);
  });

  test('a link code the BFF no longer knows lands on /home with link_expired', async ({ page }) => {
    await page.goto('/?yahoo=confirm#link=stale-code');
    await expect(page).toHaveURL('/home?yahoo=error&reason=link_expired');
  });

  test('confirm without a link code says claim_failed and claims nothing', async ({
    page,
    who,
  }) => {
    await page.goto('/?yahoo=confirm');
    await expect(page).toHaveURL('/home?yahoo=error&reason=claim_failed');
    const claims = (await requestsOf(who!)).filter((r) => r.path.endsWith('/connect/complete'));
    expect(claims).toEqual([]);
  });

  test('an error from Yahoo goes to /home without its query', async ({ page }) => {
    await page.goto('/?yahoo=error');
    await expect(page).toHaveURL('/home');
  });

  test('an error from Yahoo goes back to the page the connect started from', async ({ page }) => {
    await page.goto('/privacy');
    await page.evaluate((key) => sessionStorage.setItem(key, '/start-bench'), RETURN_KEY);
    await page.goto('/?yahoo=error&reason=denied');
    // The remembered page as stored, as on the confirm path: Yahoo's query is dropped.
    await expect(page).toHaveURL('/start-bench');
  });
});

test.describe('an admin', () => {
  test.use({ signedInAs: 'admin' });

  test("the service account's confirm claims through the admin API and lands on /admin", async ({
    page,
    who,
  }) => {
    await page.goto('/?yahoo=confirm&account=service#link=mock-link-code');
    await expect(page).toHaveURL('/admin?yahoo=connected');
    const claims = (await requestsOf(who!)).filter((r) => r.path.endsWith('/connect/complete'));
    expect(claims.map((r) => r.path)).toEqual(['/api/v1/admin/yahoo/connect/complete']);
  });

  test('an error from Yahoo lands on /admin with its query', async ({ page }) => {
    await page.goto('/?yahoo=error&reason=denied');
    await expect(page).toHaveURL('/admin?yahoo=error&reason=denied');
  });
});

test.describe('a visitor', () => {
  test('confirm while signed out drops the query and shows the landing page', async ({ page }) => {
    await page.goto('/?yahoo=confirm#link=mock-link-code');
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
