import { MOCK_PASSWORD, persona } from '../mock-bff/personas.ts';
import { expect, test } from '../support/mock.ts';

/**
 * How a session lives across pages, reloads and sign-out today. The React pages share it with no
 * code of their own (docs/REACT-MIGRATION.md, "Coexistence"): both read the same local-storage
 * keys and the BFF's refresh cookie, so what is pinned here is exactly what each side must keep.
 */
const historyLength = (page: import('@playwright/test').Page): Promise<number> =>
  page.evaluate(() => history.length);

test.describe('signed in', () => {
  test.use({ signedInAs: 'user' });

  test('in-app navigation and a reload keep the session', async ({ page }) => {
    await page.goto('/home');
    await page.getByRole('link', { name: 'Power Rankings' }).first().click();
    await expect(page).toHaveURL('/team-power-rankings');
    await page.reload();
    await expect(page).toHaveURL('/team-power-rankings');
    await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('auth_token'))).toMatch(/^ey/);
  });

  test('signing out clears the session and lands on /login', async ({ page }) => {
    await page.goto('/team-power-rankings');
    await expect(page.getByRole('heading', { name: 'Team Power Rankings' })).toBeVisible();
    const before = await historyLength(page);
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL('/login');
    // A new entry, not a replaced one.
    expect(await historyLength(page)).toBe(before + 1);
    // Only the analytics answer outlives the session.
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual([
      'slapstat_analytics_consent',
    ]);

    // Back is an in-app navigation to the guarded page, which the guard turns away in place:
    // the entry is replaced, so history does not grow.
    await page.goBack();
    await expect(page).toHaveURL('/login?returnUrl=%2Fteam-power-rankings');
    expect(await historyLength(page)).toBe(before + 1);
  });
});

test.describe('signed out', () => {
  test('a guarded page sends a visitor to /login with the whole address as returnUrl', async ({
    page,
  }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
    await page.goto('/projections?view=x&y=a%20b#frag');
    // The query and the fragment ride along, encoded once more (`%20` becomes `%2520`).
    await expect(page).toHaveURL('/login?returnUrl=%2Fprojections%3Fview%3Dx%26y%3Da%2520b%23frag');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    // The redirect replaces the guarded page's entry: Back goes to the page before it.
    await page.goBack();
    await expect(page).toHaveURL('/privacy');
  });

  test('a query key named after a method of Object rides along in returnUrl like any other', async ({
    page,
  }) => {
    await page.goto('/home?constructor=x&toString=1&a=1&constructor=y');
    // Angular gathers a repeated key's values at its first place.
    await expect(page).toHaveURL(
      '/login?returnUrl=%2Fhome%3Fconstructor%3Dx%26constructor%3Dy%26toString%3D1%26a%3D1',
    );
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('signing in finishes on returnUrl, as a new history entry', async ({ page }) => {
    const who = persona('user', 'flow-sign-in');
    await page.goto('/login?returnUrl=%2Fprojections%3Fa%3D1');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('auth_return_url'))).toBe(
      '/projections?a=1',
    );
    await page.getByLabel('Email').fill(who.email);
    await page.getByLabel('Password').fill(MOCK_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/projections?a=1');
    expect(await page.evaluate(() => sessionStorage.getItem('auth_return_url'))).toBeNull();
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual([
      'auth_token',
      'email_verified',
      'is_admin',
      'slapstat_analytics_consent',
    ]);
    await page.goBack();
    await expect(page).toHaveURL('/login?returnUrl=%2Fprojections%3Fa%3D1');
  });

  test('the refresh cookie restores a session whose token is gone', async ({ page, context }) => {
    const who = persona('user', 'flow-restore');
    await page.goto('/login');
    await page.getByLabel('Email').fill(who.email);
    await page.getByLabel('Password').fill(MOCK_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/home');
    const cookies = await context.cookies();
    expect(cookies.map(({ name, path, httpOnly }) => ({ name, path, httpOnly }))).toEqual([
      { name: 'slapstat_refresh', path: '/api/v1/auth', httpOnly: true },
    ]);

    // Safari empties local storage and leaves the cookie: the guard waits for the restore.
    await page.evaluate(() => localStorage.removeItem('auth_token'));
    await page.goto('/projections');
    await expect(page).toHaveURL('/projections');
    await expect(page.getByRole('heading', { name: 'My Projections' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('auth_token'))).toMatch(/^ey/);
  });
});
