import type { Page } from '@playwright/test';
import { MOCK_PASSWORD, persona } from '../mock-bff/personas.ts';
import { expect, MOCK_URL, test } from '../support/mock.ts';

/**
 * The shell around every page, on the policy pages, the first React serves (wave 2 of
 * docs/REACT-MIGRATION.md): what opening a page asks of the BFF, how it scrolls, and how the
 * account menu takes the keyboard. Each holds for Angular's build as well, except where a comment
 * says the two differ.
 */

/** Every request the page makes of the BFF from now on, as `METHOD /path`, sorted. */
function bffRequests(page: Page): () => string[] {
  const seen: string[] = [];
  const bff = new URL(MOCK_URL).origin;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin === bff) {
      seen.push(`${request.method()} ${url.pathname}`);
    }
  });
  return () => seen.toSorted((a, b) => a.localeCompare(b));
}

/**
 * What the page reports as an error from now on: a thrown error, or a console error other than a
 * request's failure, which Chrome logs for every refused or 4xx request and the request tests pin.
 */
function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      errors.push(message.text());
    }
  });
  return errors;
}

const scrollY = (page: Page): Promise<number> => page.evaluate(() => Math.round(window.scrollY));

test.describe('signed in', () => {
  test.use({ signedInAs: 'user' });

  // A prerendered page is the signed-out page: the shell has to become the reader's without an
  // error (React hydrates it; Angular drew it again).
  test('a prerendered policy page opens with the signed-in header, and no error', async ({
    page,
  }) => {
    const errors = errorsOf(page);
    await page.goto('/privacy');

    await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign In' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  });

  test('opening a page asks for the account, its picture, the plan and the features, once each', async ({
    page,
  }) => {
    const requests = bffRequests(page);
    await page.goto('/privacy');
    await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
    await page.waitForLoadState('networkidle');

    expect(requests()).toEqual([
      'GET /api/v1/account',
      'GET /api/v1/account/avatar',
      'GET /api/v1/billing/entitlements',
      'GET /api/v1/features',
    ]);
  });

  test('the account menu opens from the keyboard at its first item, and closes back to its button', async ({
    page,
  }) => {
    await page.goto('/privacy');
    const trigger = page.getByRole('button', { name: 'Account menu' });
    await trigger.focus();

    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByRole('menuitem', { name: 'Sign Out' })).toBeFocused();
    await page.keyboard.press('Escape');

    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  test('Tab and Shift+Tab leave the open account menu closed, for what comes after and before its button', async ({
    page,
  }) => {
    await page.goto('/privacy');
    const trigger = page.getByRole('button', { name: 'Account menu' });

    await trigger.click();
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'privacy@slapstat.com' }).first()).toBeFocused();

    await trigger.click();
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.locator('header .nav-premium')).toBeFocused();
  });
});

test.describe('signed out', () => {
  test('opening a page asks for the features and tries the refresh cookie', async ({ page }) => {
    const requests = bffRequests(page);
    await page.goto('/privacy');
    await expect(page.getByRole('link', { name: 'Sign In' }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');

    expect(requests()).toEqual(['GET /api/v1/features', 'POST /api/v1/auth/refresh']);
  });

  // Neither app scrolls on a navigation of its own: a link keeps the window where it was, and
  // Back and Forward leave it to the browser, which puts it back. (Angular's build lands a few
  // pixels off after the link, 1232 here: Chrome's scroll anchoring moves the window while Angular
  // takes one page out and puts the next in. React swaps them in one go.)
  test('a link keeps the window where it was, and Back and Forward put it back', async ({
    page,
  }) => {
    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: 'Terms and conditions' })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 1200));
    // Clicked from the page's own script, so the click itself scrolls nothing into view.
    await page.locator('main a[href="/privacy"]').evaluate((link: HTMLElement) => link.click());
    await expect(page).toHaveURL('/privacy');
    await expect.poll(() => scrollY(page)).toBe(1200);
    await page.evaluate(() => window.scrollTo(0, 300));

    await page.goBack();
    await expect(page).toHaveURL('/terms');
    await expect.poll(() => scrollY(page)).toBe(1200);
    await page.goForward();
    await expect(page).toHaveURL('/privacy');
    await expect.poll(() => scrollY(page)).toBe(300);
  });

  // Where the two differ: Angular drew a prerendered page again instead of hydrating it, which
  // lost the browser's jump to the fragment, and opened at the top (docs/REACT-MIGRATION.md,
  // "Where React differs").
  test('the old refund policy address opens the terms at their refunds section', async ({
    page,
  }) => {
    await page.goto('/refunds');

    await expect(page).toHaveURL('/terms#refunds');
    await expect
      .poll(() =>
        page.evaluate(() => document.getElementById('refunds')!.getBoundingClientRect().top),
      )
      .toBeCloseTo(0, 0);
  });
});

test.describe('the old refund policy address with a slash', () => {
  // nginx's 301 matches `/refunds` alone, so `/refunds/` reaches the app, whose redirect takes the
  // address's place: Back goes to the page before it, not to an address that sends it on again.
  test('is replaced by the terms, so Back returns to the page before it', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
    await page.goto('/refunds/');
    await expect(page).toHaveURL('/terms#refunds');
    await expect(page.getByRole('heading', { name: 'Terms and conditions' })).toBeVisible();

    await page.goBack();

    await expect(page).toHaveURL('/privacy');
  });
});

test.describe('signed in with the refresh cookie', () => {
  // Signing out of a React page leaves for Angular's /login with a page load, which would cancel
  // a logout still on its way: the cookie would stay, and /login would sign straight back in.
  test('signing out of a policy page clears the cookie before /login opens, which stays signed out', async ({
    page,
    context,
  }) => {
    const who = persona('user', 'flow-sign-out-react');
    await page.goto('/login');
    await page.getByLabel('Email').fill(who.email);
    await page.getByLabel('Password').fill(MOCK_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/home');
    await page.goto('/privacy');
    await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
    const requests = bffRequests(page);
    // A BFF a moment slow to answer: a page load that does not wait would beat the cleared cookie
    // to /login's restore.
    await page.route(/\/api\/v1\/auth\/logout$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      await route.continue();
    });

    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign Out' }).click();

    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect.poll(() => context.cookies()).toEqual([]);
    expect(requests()).toContain('POST /api/v1/auth/logout');
    // React's /login is a page load, whose restore has asked by now; Angular's is in-app.
    await expect(page.getByRole('button', { name: 'Account menu' })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('auth_token'))).toBeNull();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect.poll(() => requests()).toContain('POST /api/v1/auth/refresh');
    expect(await page.evaluate(() => localStorage.getItem('auth_token'))).toBeNull();
  });
});
