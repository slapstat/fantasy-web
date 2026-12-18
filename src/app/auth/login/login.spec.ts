import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginComponent } from './login';
import { AuthFormComponent } from '../auth-form/auth-form';
import { AuthService } from '../../services/auth.service';
import { SERVER_UNREACHABLE_MESSAGE } from '../../shared/http-error';

/**
 * The sign-in page had no spec of its own: what it does was pinned here, against Angular's
 * component, before the page moved to React (docs/REACT-MIGRATION.md, wave 4), so the React page
 * (app/auth/login/login.spec.tsx) answers to the same scenarios.
 */
const rememberReturnUrl = vi.fn();
const login = vi.fn();
const facebookLogin = vi.fn();
const startGoogleRedirect = vi.fn();

async function render(queryParams: Record<string, string> = {}) {
  await MockBuilder(LoginComponent)
    .provide({
      provide: AuthService,
      useValue: { rememberReturnUrl, login, facebookLogin, startGoogleRedirect },
    })
    .provide({
      provide: ActivatedRoute,
      useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
    });
  const fixture = MockRender(LoginComponent);
  await fixture.whenStable();
  return fixture;
}

const form = () => ngMocks.find(AuthFormComponent);
const input = (name: string): unknown => ngMocks.input(form(), name);

function submit(fixture: { detectChanges(): void }, email: string, password: string) {
  ngMocks.output(form(), 'formSubmit').emit({ email, password });
  fixture.detectChanges();
}

describe('LoginComponent', () => {
  beforeEach(() => {
    rememberReturnUrl.mockReset();
    login.mockReset();
    facebookLogin.mockReset();
    startGoogleRedirect.mockReset();
  });

  it('hands the return URL to AuthService, which holds it across the hop to Google', async () => {
    await render({ returnUrl: '/projections?a=1' });

    expect(rememberReturnUrl).toHaveBeenCalledExactlyOnceWith('/projections?a=1');
  });

  it('forgets an earlier return URL when it arrives without one', async () => {
    await render();

    expect(rememberReturnUrl).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('draws the sign-in form, with the way to a forgotten password and to registering', async () => {
    await render();

    expect(input('title')).toBe('Sign in');
    expect(input('subtitle')).toBe('Welcome back to SlapStat');
    expect(input('submitLabel')).toBe('Sign in');
    expect(input('loadingLabel')).toBe('Signing in');
    expect(input('footerText')).toBe("Don't have an account?");
    expect(input('footerLinkLabel')).toBe('Register');
    expect(input('footerLinkRoute')).toBe('/register');
    expect(input('showForgotPasswordLink')).toBe(true);
    // Signing in asks neither for the password rules nor for the password twice.
    expect(input('enforcePasswordPolicy')).toBeFalsy();
    expect(input('requireConfirmPassword')).toBeFalsy();
    expect(input('errorMessage')).toBeNull();
    expect(input('isLoading')).toBe(false);
  });

  it('signs in with what the form hands up, busy until the answer comes', async () => {
    const answer = new Subject<unknown>();
    login.mockReturnValue(answer);
    const fixture = await render();

    submit(fixture, 'manager@example.com', 'Password1');

    expect(login).toHaveBeenCalledExactlyOnceWith({
      email: 'manager@example.com',
      password: 'Password1',
    });
    expect(input('isLoading')).toBe(true);

    // AuthService stores the session and goes on to the return URL itself; the page only stops
    // being busy, so a navigation that fails does not leave the button spinning.
    answer.next({});
    answer.complete();
    fixture.detectChanges();

    expect(input('isLoading')).toBe(false);
    expect(input('errorMessage')).toBeNull();
  });

  it('says the email or password is wrong when the sign-in is refused', async () => {
    login.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    const fixture = await render();

    submit(fixture, 'manager@example.com', 'wrong');

    expect(input('errorMessage')).toBe('Invalid email or password.');
    expect(input('isLoading')).toBe(false);
  });

  it.each([0, 503])(
    'says the server cannot be reached when the sign-in gets status %i',
    async (status) => {
      login.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      const fixture = await render();

      submit(fixture, 'manager@example.com', 'Password1');

      expect(input('errorMessage')).toBe(SERVER_UNREACHABLE_MESSAGE);
    },
  );

  it('clears the last error when the form is sent again', async () => {
    login.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 401 })));
    login.mockReturnValueOnce(NEVER);
    const fixture = await render();
    submit(fixture, 'manager@example.com', 'wrong');

    submit(fixture, 'manager@example.com', 'Password1');

    expect(input('errorMessage')).toBeNull();
    expect(input('isLoading')).toBe(true);
  });

  it('clears the error and leaves for Google', async () => {
    login.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    const fixture = await render();
    submit(fixture, 'manager@example.com', 'wrong');

    ngMocks.output(form(), 'googleLogin').emit();
    fixture.detectChanges();

    expect(startGoogleRedirect).toHaveBeenCalledOnce();
    expect(input('errorMessage')).toBeNull();
  });

  it('signs in with the token Facebook hands back, busy until the answer comes', async () => {
    const answer = new Subject<unknown>();
    facebookLogin.mockReturnValue(answer);
    const fixture = await render();

    ngMocks.output(form(), 'facebookSubmit').emit('fb-token');
    fixture.detectChanges();

    expect(facebookLogin).toHaveBeenCalledExactlyOnceWith('fb-token');
    expect(input('isLoading')).toBe(true);
    answer.next({});
    answer.complete();
    fixture.detectChanges();
    expect(input('isLoading')).toBe(false);
  });

  it('says Facebook sign-in failed when the BFF refuses the token', async () => {
    facebookLogin.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    const fixture = await render();

    ngMocks.output(form(), 'facebookSubmit').emit('fb-token');
    fixture.detectChanges();

    expect(input('errorMessage')).toBe('Facebook sign-in failed.');
    expect(input('isLoading')).toBe(false);
  });

  it('keeps nothing from a sign-in that succeeded as an error', async () => {
    login.mockReturnValue(of({}));
    const fixture = await render();

    submit(fixture, 'manager@example.com', 'Password1');

    expect(input('errorMessage')).toBeNull();
    expect(input('isLoading')).toBe(false);
  });
});
