import type { Page } from '@playwright/test';
import { MOCK_PASSWORD, persona } from '../mock-bff/personas.ts';
import { expect, MOCK_URL, test, WEB_URL } from '../support/mock.ts';

/**
 * The sign-in pages (wave 4 of docs/REACT-MIGRATION.md): when a form says what is wrong, where a
 * return URL goes, what each page asks of the BFF and with which headers, and how Google's round
 * trip starts and ends. Taken from Angular's build first, and held unchanged against React's.
 */

/**
 * The headers of the first request of each kind the page makes of the BFF from now on, by
 * `METHOD /path`.
 */
function bffHeaders(page: Page): Map<string, Record<string, string>> {
  const seen = new Map<string, Record<string, string>>();
  const bff = new URL(MOCK_URL).origin;
  page.on('request', (request) => {
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname}`;
    // The first of each: a page load into the other app asks for the features again, signed in.
    if (url.origin === bff && request.method() !== 'OPTIONS' && !seen.has(key)) {
      seen.set(key, request.headers());
    }
  });
  return seen;
}

/** The headers that say what is sent and what is wanted back; the rest are the browser's. */
function negotiated(headers: Record<string, string> | undefined): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const name of ['accept', 'content-type', 'authorization']) {
    if (headers?.[name] !== undefined) {
      kept[name] = name === 'authorization' ? headers[name].split(' ')[0] : headers[name];
    }
  }
  return kept;
}

const emailField = (page: Page) => page.getByLabel('Email');
const passwordField = (page: Page) => page.getByLabel('Password', { exact: true });
const newPasswordField = (page: Page) => page.getByLabel('New password');
const confirmField = (page: Page) => page.getByLabel('Confirm password');
const fieldErrors = (page: Page) => page.locator('[data-slot="field-error"]');

test.describe('signed out', () => {
  test('the sign-in form names a missing field once it is left, and every field once sent', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(fieldErrors(page)).toHaveCount(0);

    await emailField(page).click();
    await page.keyboard.press('Tab');
    await expect(fieldErrors(page)).toHaveText(['Email is required.']);
    await expect(emailField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(passwordField(page)).not.toHaveAttribute('aria-invalid');

    // Going back to the email leaves the password, which now names itself; a bad address says so.
    await emailField(page).fill('nope');
    await expect(fieldErrors(page)).toHaveText([
      'Enter a valid email address.',
      'Password is required.',
    ]);
    await expect(passwordField(page)).toHaveAttribute('aria-invalid', 'true');

    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(fieldErrors(page)).toHaveText([
      'Enter a valid email address.',
      'Password is required.',
    ]);
    await expect(page).toHaveURL('/login');

    // The fields carry the limits the BFF enforces, and which of them are required.
    await expect(emailField(page)).toHaveAttribute('maxlength', '254');
    await expect(emailField(page)).toHaveAttribute('required', '');
    await expect(passwordField(page)).toHaveAttribute('maxlength', '72');
    await expect(passwordField(page)).toHaveAttribute('required', '');
  });

  test('a refused sign-in says so and stays on the form, and the next attempt clears it', async ({
    page,
  }) => {
    const who = persona('user', 'flow-refused');
    await page.goto('/login');
    await emailField(page).fill(who.email);
    await passwordField(page).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page.locator('[data-slot="alert"]')).toHaveText('Invalid email or password.');
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();

    await passwordField(page).fill(MOCK_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/home');
  });

  test('a return URL to another site is dropped, and signing in lands on /home', async ({
    page,
  }) => {
    const who = persona('user', 'flow-foreign-return');
    await page.goto('/login?returnUrl=%2F%2Fevil.example%2Fpath');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('auth_return_url'))).toBeNull();

    await emailField(page).fill(who.email);
    await passwordField(page).fill(MOCK_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/home');
  });

  test('the forms carry the query across as the visitor moves between them', async ({ page }) => {
    await page.goto('/login?returnUrl=%2Fprojections%3Fa%3D1&x=a+b');
    const register = page.getByRole('link', { name: 'Register' });
    // Angular's router writes the query again from what it read: `+` comes back as `%20`.
    await expect(register).toHaveAttribute(
      'href',
      '/register?returnUrl=%2Fprojections%3Fa%3D1&x=a%20b',
    );
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password?returnUrl=%2Fprojections%3Fa%3D1&x=a%20b',
    );

    await register.click();
    await expect(page).toHaveURL('/register?returnUrl=%2Fprojections%3Fa%3D1&x=a%20b');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('auth_return_url'))).toBe(
      '/projections?a=1',
    );

    await page.getByRole('link', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/login?returnUrl=%2Fprojections%3Fa%3D1&x=a%20b');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL('/forgot-password?returnUrl=%2Fprojections%3Fa%3D1&x=a%20b');
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      '/login?returnUrl=%2Fprojections%3Fa%3D1&x=a%20b',
    );

    // Back walks the same entries, each a page of its own.
    await page.goBack();
    await expect(page).toHaveURL('/login?returnUrl=%2Fprojections%3Fa%3D1&x=a%20b');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('the forms carry a query key named after a method of Object like any other', async ({
    page,
  }) => {
    await page.goto('/login?constructor=x&hasOwnProperty=1&returnUrl=%2Fhome');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password?constructor=x&hasOwnProperty=1&returnUrl=%2Fhome',
    );
  });

  test('registering checks the password as it is typed and lands on /home unverified', async ({
    page,
  }) => {
    const who = persona('user', 'flow-register');
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
    const met = page.getByRole('listitem').filter({ hasText: '(done)' });
    const status = page.getByRole('status').filter({ hasText: 'requirements met' });

    await expect(met).toHaveCount(0);
    await expect(status).toHaveText('0 of 4 requirements met');
    await emailField(page).fill(who.email);
    await passwordField(page).fill('weakpass');
    await expect(met).toHaveCount(2);
    await expect(status).toHaveText('2 of 4 requirements met');

    // The weak password is marked, but in the checklist rather than in words of its own.
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(fieldErrors(page)).toHaveText(['Please confirm your password.']);
    await expect(passwordField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(confirmField(page)).not.toHaveAttribute('required');
    await expect(confirmField(page)).not.toHaveAttribute('maxlength');

    await passwordField(page).fill('Password1');
    await expect(met).toHaveCount(4);
    await confirmField(page).fill('Password2');
    await expect(fieldErrors(page)).toHaveText(['Passwords do not match.']);
    await confirmField(page).fill('Password1');
    await expect(fieldErrors(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page).toHaveURL('/home');
    expect(await page.evaluate(() => localStorage.getItem('email_verified'))).toBe('false');
    await expect(page.getByText('Please verify your email.')).toBeVisible();
  });

  test('Enter in the prerendered sign-up form before its scripts run sends nothing, and the page then signs up', async ({
    page,
  }) => {
    const who = persona('user', 'flow-register-before-scripts');
    const password = 'Password1';
    const requested: string[] = [];
    const documents: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      requested.push(request.url());
      if (request.isNavigationRequest()) {
        documents.push(`${request.method()} ${url.pathname}${url.search}`);
      }
    });
    // React's scripts held back, as on a slow connection: the page is its prerendered HTML alone.
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/react-assets\/.*\.js$/, async (route) => {
      await released;
      await route.continue();
    });

    await page.goto('/register?returnUrl=%2Fprojections', { waitUntil: 'domcontentloaded' });
    await emailField(page).fill(who.email);
    await passwordField(page).fill(password);
    await passwordField(page).press('Enter');

    // The page runs, on the address it was opened at. A form the browser sent itself went as a GET
    // with every named field in the address, the password too, and reloaded the page without its
    // return URL.
    release();
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      '/login?returnUrl=%2Fprojections',
    );
    expect(documents).toEqual(['GET /register?returnUrl=%2Fprojections']);
    const leaked = [who.email, encodeURIComponent(who.email), password];
    expect(requested.filter((url) => leaked.some((value) => url.includes(value)))).toEqual([]);

    // What was typed is kept, and the page sends it: the confirmation first, then the account.
    await expect(emailField(page)).toHaveValue(who.email);
    await passwordField(page).press('Enter');
    await expect(fieldErrors(page)).toHaveText(['Please confirm your password.']);
    await confirmField(page).fill(password);
    await confirmField(page).press('Enter');
    await expect(page).toHaveURL('/projections');
  });

  test('a visitor sent from a shared board is told why they need an account', async ({ page }) => {
    await page.goto('/register?reason=shared-board&returnUrl=%2Fs%2Fabc');
    await expect(page.locator('h1 + p')).toHaveText(
      'You need an account to save a copy of this projection.',
    );
    await page.goto('/register?reason=you-have-won');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
    await expect(page.locator('h1 + p')).toHaveCount(0);
  });

  test('a forgotten password checks the address, sends the link and says so', async ({ page }) => {
    await page.goto('/forgot-password?returnUrl=%2Fhome');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(fieldErrors(page)).toHaveText(['Email is required.']);
    await emailField(page).fill('nope');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(fieldErrors(page)).toHaveText(['Enter a valid email address.']);

    await emailField(page).fill('someone@example.test');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'sign in', exact: true })).toHaveAttribute(
      'href',
      '/login?returnUrl=%2Fhome',
    );
  });

  test('a reset link without a token is turned away, with the way to a new one', async ({
    page,
  }) => {
    await page.goto('/reset-password');
    await expect(page.getByRole('heading', { name: 'Invalid link' })).toBeVisible();
    await page.getByRole('link', { name: 'Request a new reset link' }).click();
    await expect(page).toHaveURL('/forgot-password');
    await expect(page.getByRole('heading', { name: 'Forgot password?' })).toBeVisible();
  });

  test('a reset holds a weak or mismatched password back, then sets the new one', async ({
    page,
  }) => {
    const sent: unknown[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/api/v1/auth/password/reset')) {
        sent.push(request.postDataJSON());
      }
    });
    await page.goto('/reset-password?token=mock-reset-token');
    await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
    await newPasswordField(page).fill('weakpass');
    await confirmField(page).fill('weakpass');
    await page.getByRole('button', { name: 'Reset password' }).click();
    await expect(newPasswordField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(fieldErrors(page)).toHaveCount(0);
    await expect(newPasswordField(page)).toHaveAttribute('maxlength', '72');

    await newPasswordField(page).fill('Password1');
    await confirmField(page).fill('Password2');
    await page.getByRole('button', { name: 'Reset password' }).click();
    await expect(fieldErrors(page)).toHaveText(['Passwords do not match.']);
    expect(sent).toEqual([]);

    await confirmField(page).fill('Password1');
    await page.getByRole('button', { name: 'Reset password' }).click();
    await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();
    expect(sent).toEqual([{ token: 'mock-reset-token', newPassword: 'Password1' }]);
    await page.getByRole('link', { name: 'Go to sign in' }).click();
    await expect(page).toHaveURL('/login');
  });

  test('a verification link without a token is turned away, and one with a token confirms', async ({
    page,
  }) => {
    await page.goto('/verify-email');
    await expect(page.getByRole('heading', { name: 'Invalid link' })).toBeVisible();
    await expect(page.getByText('This verification link is missing or invalid.')).toBeVisible();

    await page.goto('/verify-email?token=mock-verify-token');
    await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('email_verified'))).toBe('true');
    await expect(page.getByRole('link', { name: 'Go to your projections' })).toHaveAttribute(
      'href',
      '/projections',
    );
  });

  test("Google's return says why it failed, and fails closed on a state it did not send", async ({
    page,
  }) => {
    const exchanges: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/v1/auth/google')) {
        exchanges.push(request.postData() ?? '');
      }
    });

    await page.goto('/auth/google/callback');
    await expect(page.getByRole('heading', { name: 'Sign-in failed' })).toBeVisible();
    await expect(page.getByText('Google sign-in failed.')).toBeVisible();

    await page.goto('/auth/google/callback?error=access_denied');
    await expect(
      page.getByText(
        'Google sign-in was cancelled. You can sign in with Google again or use your email and password.',
      ),
    ).toBeVisible();

    await page.goto('/auth/google/callback?code=c-1&state=not-ours');
    await expect(page.getByText('Google sign-in failed.')).toBeVisible();
    expect(exchanges).toEqual([]);

    // With the state it sent, the code goes to the BFF; the mock refuses it, as a bad code would.
    await page.evaluate(() => sessionStorage.setItem('google_oauth_state', 'st-1'));
    await page.goto('/auth/google/callback?code=c-1&state=st-1');
    await expect(page.getByText('Google sign-in failed.')).toBeVisible();
    expect(exchanges.map((body) => JSON.parse(body) as unknown)).toEqual([
      { code: 'c-1', redirectUri: `${WEB_URL}/auth/google/callback` },
    ]);
    expect(await page.evaluate(() => sessionStorage.getItem('google_oauth_state'))).toBeNull();
    await page.getByRole('link', { name: 'Back to sign in' }).click();
    await expect(page).toHaveURL('/login');
  });

  test("Continue with Google leaves for Google's consent page with a state of its own", async ({
    page,
  }) => {
    await page.route('https://accounts.google.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<p>consent</p>' }),
    );
    await page.goto('/register');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\//);

    const url = new URL(page.url());
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const params = Object.fromEntries(url.searchParams);
    expect(params).toEqual({
      client_id: 'mock-client-id.apps.googleusercontent.com',
      redirect_uri: `${WEB_URL}/auth/google/callback`,
      response_type: 'code',
      scope: 'openid email profile',
      state: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown as string,
      prompt: 'select_account',
    });
    // The state waits in this tab for the way back.
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('google_oauth_state'))).toBe(
      params['state'],
    );
  });

  test('each sign-in request carries the headers of the generated client', async ({ page }) => {
    const who = persona('user', 'flow-headers');
    const headers = bffHeaders(page);
    await page.goto('/forgot-password');
    await emailField(page).fill(who.email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await page.goto('/verify-email?token=mock-verify-token');
    await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
    await page.goto('/login');
    await emailField(page).fill(who.email);
    await passwordField(page).fill(MOCK_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/home');
    await page.waitForLoadState('networkidle');

    const json = { accept: 'application/json', 'content-type': 'application/json' };
    const noContent = { accept: '*/*', 'content-type': 'application/json' };
    expect(negotiated(headers.get('POST /api/v1/auth/password/forgot'))).toEqual(noContent);
    expect(negotiated(headers.get('POST /api/v1/auth/verify'))).toEqual(noContent);
    expect(negotiated(headers.get('POST /api/v1/auth/login'))).toEqual(json);
    expect(negotiated(headers.get('GET /api/v1/features'))).toEqual({ accept: 'application/json' });
  });
});

test.describe('signed in, unverified', () => {
  test.use({ signedInAs: 'user' });

  test('verifying the address takes the nudge away', async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('verified-once')) {
        localStorage.setItem('email_verified', 'false');
      }
    });
    await page.goto('/verify-email?token=mock-verify-token');
    await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();
    await expect(page.getByText('Please verify your email.')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('email_verified'))).toBe('true');
    await page.evaluate(() => sessionStorage.setItem('verified-once', '1'));
    await page.getByRole('link', { name: 'Go to your projections' }).click();
    await expect(page).toHaveURL('/projections');
    await expect(page.getByText('Please verify your email.')).toHaveCount(0);
  });
});

test.describe('signed in with the refresh cookie', () => {
  /**
   * Signing out clears the refresh cookie with the BFF's answer. A page load to the form before
   * that answer would cancel it, and the form's page would sign this browser straight back in from
   * the cookie: so however slow the answer, the form shows signed out.
   */
  test('signing out stays signed out on the form, however slowly the BFF answers', async ({
    page,
  }) => {
    const who = persona('user', 'flow-slow-sign-out');
    await page.goto('/login');
    await emailField(page).fill(who.email);
    await passwordField(page).fill(MOCK_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/home');
    await page.goto('/team-power-rankings');
    await expect(page.getByRole('heading', { name: 'Team Power Rankings' })).toBeVisible();
    await page.route('**/api/v1/auth/logout', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.continue();
    });

    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign Out' }).click();

    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    // Long enough for the form's page to have asked for a session from the cookie, and had one.
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => localStorage.getItem('auth_token'))).toBeNull();
    await expect(page.getByRole('button', { name: 'Account menu' })).toHaveCount(0);
  });
});
