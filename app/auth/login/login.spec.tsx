import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { environment } from '../../../src/environments/environment';
import { SERVER_UNREACHABLE_MESSAGE } from '../../../src/app/shared/http-error-rules';
import { HttpError } from '../../http/http-error';
import { renderAt } from '../../testing/render-at';
import { auth } from '../auth';
import Login from './login';
import type { AuthResponse } from '../../session/session-store';

// Ported from src/app/auth/login/login.spec.ts, the sign-in page's scenarios pinned on Angular's
// component before the move. Where that spec reads the inputs Angular's page hands its form, this
// one reads what the form draws from them.

/** A promise the spec settles when it chooses, as the Subjects of the Angular spec did. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** What the BFF answers a sign-in with; the pages read none of it. */
const signedIn: AuthResponse = {
  token: 't',
  expiresInSeconds: 900,
  refreshExpiresInSeconds: 2592000,
  admin: false,
  emailVerified: true,
};

function render(path = '/login') {
  return renderAt(<Login />, path);
}

const field = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLInputElement>(`#${id}`)!;
const submitButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const errorBanner = (container: HTMLElement) =>
  container.querySelector('[data-slot="alert"]')?.textContent ?? null;
const isLoading = (container: HTMLElement) => submitButton(container).disabled;

async function submit(container: HTMLElement, email: string, password: string) {
  await userEvent.clear(field(container, 'email'));
  await userEvent.type(field(container, 'email'), email);
  await userEvent.clear(field(container, 'password'));
  await userEvent.type(field(container, 'password'), password);
  await userEvent.click(submitButton(container));
}

describe('Login', () => {
  let rememberReturnUrl: MockInstance<typeof auth.rememberReturnUrl>;
  let login: MockInstance<typeof auth.login>;
  let facebookLogin: MockInstance<typeof auth.facebookLogin>;
  let startGoogleRedirect: MockInstance<typeof auth.startGoogleRedirect>;

  beforeEach(() => {
    rememberReturnUrl = vi.spyOn(auth, 'rememberReturnUrl').mockImplementation(() => {});
    login = vi.spyOn(auth, 'login');
    facebookLogin = vi.spyOn(auth, 'facebookLogin');
    startGoogleRedirect = vi.spyOn(auth, 'startGoogleRedirect').mockImplementation(() => {});
  });

  it('hands the return URL to AuthService, which holds it across the hop to Google', () => {
    render('/login?returnUrl=%2Fprojections%3Fa%3D1');

    expect(rememberReturnUrl).toHaveBeenCalledExactlyOnceWith('/projections?a=1');
  });

  it('forgets an earlier return URL when it arrives without one', () => {
    render();

    expect(rememberReturnUrl).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('draws the sign-in form, with the way to a forgotten password and to registering', () => {
    const { container } = render();

    expect(container.querySelector('h1')?.textContent).toBe('Sign in');
    expect(container.querySelector('h1 + p')?.textContent).toBe('Welcome back to SlapStat');
    expect(submitButton(container).textContent).toBe('Sign in');
    expect(screen.getByRole('link', { name: 'Register' }).parentElement?.textContent).toBe(
      "Don't have an account? Register",
    );
    expect(screen.getByRole('link', { name: 'Register' })?.getAttribute('href')).toBe('/register');
    expect(screen.getByRole('link', { name: 'Forgot password?' })?.getAttribute('href')).toBe(
      '/forgot-password',
    );
    // Signing in asks neither for the password rules nor for the password twice.
    expect(screen.queryByRole('list', { name: 'Password requirements:' })).toBeNull();
    expect(container.querySelector('#confirmPassword')).toBeNull();
    expect(errorBanner(container)).toBeNull();
    expect(isLoading(container)).toBe(false);
  });

  it('signs in with what the form hands up, busy until the answer comes', async () => {
    const answer = deferred<typeof signedIn>();
    login.mockReturnValue(answer.promise);
    const { container } = render();

    await submit(container, 'manager@example.com', 'Password1');

    expect(login).toHaveBeenCalledExactlyOnceWith({
      email: 'manager@example.com',
      password: 'Password1',
    });
    expect(isLoading(container)).toBe(true);
    expect(container.querySelector('button[type="submit"]')?.textContent).toBe('Signing in');

    // The session store keeps the session and goes on to the return URL itself; the page only
    // stops being busy, so a navigation that fails does not leave the button spinning.
    await act(async () => answer.resolve(signedIn));

    expect(isLoading(container)).toBe(false);
    expect(errorBanner(container)).toBeNull();
  });

  it('says the email or password is wrong when the sign-in is refused', async () => {
    login.mockRejectedValue(new HttpError(401, '/api/v1/auth/login'));
    const { container } = render();

    await submit(container, 'manager@example.com', 'wrong');

    expect(errorBanner(container)).toBe('Invalid email or password.');
    expect(isLoading(container)).toBe(false);
  });

  it.each([0, 503])(
    'says the server cannot be reached when the sign-in gets status %i',
    async (status) => {
      login.mockRejectedValue(new HttpError(status, '/api/v1/auth/login'));
      const { container } = render();

      await submit(container, 'manager@example.com', 'Password1');

      expect(errorBanner(container)).toBe(SERVER_UNREACHABLE_MESSAGE);
    },
  );

  it('clears the last error when the form is sent again', async () => {
    login.mockRejectedValueOnce(new HttpError(401, '/api/v1/auth/login'));
    login.mockReturnValueOnce(new Promise(() => {}));
    const { container } = render();
    await submit(container, 'manager@example.com', 'wrong');

    await submit(container, 'manager@example.com', 'Password1');

    expect(errorBanner(container)).toBeNull();
    expect(isLoading(container)).toBe(true);
  });

  it('clears the error and leaves for Google', async () => {
    login.mockRejectedValue(new HttpError(401, '/api/v1/auth/login'));
    const { container } = render();
    await submit(container, 'manager@example.com', 'wrong');

    await userEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

    expect(startGoogleRedirect).toHaveBeenCalledOnce();
    expect(errorBanner(container)).toBeNull();
  });

  // The Facebook button is off in every build (FACEBOOK_LOGIN_ENABLED); these switch it on, with
  // Facebook's SDK stood in for by one that hands back a token at once.
  describe('with Facebook', () => {
    const original = { ...environment };

    beforeEach(() => {
      environment.facebookAppId = 'test-facebook-app-id';
      environment.facebookLoginEnabled = true;
      (window as { FB?: unknown }).FB = {
        init: vi.fn(),
        login: (callback: (response: object) => void) =>
          callback({ authResponse: { accessToken: 'fb-token' } }),
      };
    });

    afterEach(() => {
      environment.facebookAppId = original.facebookAppId;
      environment.facebookLoginEnabled = original.facebookLoginEnabled;
      delete (window as { FB?: unknown }).FB;
    });

    const continueWithFacebook = () =>
      userEvent.click(screen.getByRole('button', { name: 'Continue with Facebook' }));

    it('signs in with the token Facebook hands back, busy until the answer comes', async () => {
      const answer = deferred<typeof signedIn>();
      facebookLogin.mockReturnValue(answer.promise);
      const { container } = render();

      await continueWithFacebook();

      expect(facebookLogin).toHaveBeenCalledExactlyOnceWith('fb-token');
      expect(isLoading(container)).toBe(true);
      await act(async () => answer.resolve(signedIn));
      expect(isLoading(container)).toBe(false);
    });

    it('says Facebook sign-in failed when the BFF refuses the token', async () => {
      facebookLogin.mockRejectedValue(new HttpError(401, '/api/v1/auth/facebook'));
      const { container } = render();

      await continueWithFacebook();

      expect(errorBanner(container)).toBe('Facebook sign-in failed.');
      expect(isLoading(container)).toBe(false);
    });
  });

  it('keeps nothing from a sign-in that succeeded as an error', async () => {
    login.mockResolvedValue(signedIn);
    const { container } = render();

    await submit(container, 'manager@example.com', 'Password1');

    expect(errorBanner(container)).toBeNull();
    expect(isLoading(container)).toBe(false);
  });
});
