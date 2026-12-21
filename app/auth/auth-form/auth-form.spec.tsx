import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../src/environments/environment';
import type { AuthCredentials } from '../../../src/app/auth/auth-form/model';
import { renderAt } from '../../testing/render-at';
import { AuthForm, type AuthFormProps } from './auth-form';

// Ported from src/app/auth/auth-form/auth-form.spec.ts, scenario for scenario; the field-by-field
// timing of the errors below it is new.

const handlers = () => ({
  onFormSubmit: vi.fn<(credentials: AuthCredentials) => void>(),
  onGoogleLogin: vi.fn<() => void>(),
  onFacebookSubmit: vi.fn<(token: string) => void>(),
});

function renderForm(props: Partial<AuthFormProps>, path = '/login') {
  const on = handlers();
  const view = renderAt(
    <AuthForm
      title="Sign in"
      subtitle="Welcome back"
      submitLabel="Sign in"
      loadingLabel="Signing in"
      footerText="Don't have an account?"
      footerLinkLabel="Register"
      footerLinkRoute="/register"
      {...on}
      {...props}
    />,
    path,
  );
  return { ...view, on };
}

const render = (isLoading: boolean) => renderForm({ isLoading });

const renderRegister = (path = '/register') =>
  renderForm(
    {
      title: 'Create account',
      subtitle: 'Join Fantasy Hockey today',
      submitLabel: 'Create account',
      loadingLabel: 'Creating account',
      footerText: 'Already have an account?',
      footerLinkLabel: 'Sign in',
      footerLinkRoute: '/login',
      enforcePasswordPolicy: true,
      requireConfirmPassword: true,
      isLoading: false,
    },
    path,
  );

const field = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLInputElement>(`#${id}`)!;

/** The error lines under a field, in order. */
const errorsUnder = (container: HTMLElement, id: string) =>
  [...field(container, id).closest('.form-group')!.querySelectorAll('.field-error')].map(
    (error) => error.textContent,
  );

describe('AuthForm', () => {
  it('renders no subtitle line when the page passes none', () => {
    const { container } = renderForm({
      title: 'Create account',
      subtitle: undefined,
      submitLabel: 'Create account',
      loadingLabel: 'Creating account',
      footerText: 'Already have an account?',
      footerLinkLabel: 'Sign in',
      footerLinkRoute: '/login',
      isLoading: false,
    });

    expect(container.querySelector('.auth-subtitle')).toBeNull();
  });

  /**
   * Where a visitor was headed rides on the URL as ?returnUrl=, and changing their mind about
   * which form they wanted should not lose it. AuthService forgets a return URL it is not handed
   * on arrival, so this link is what carries it across.
   */
  it('keeps the query string when switching to the other form', () => {
    const { container } = renderForm({}, '/login?returnUrl=%2Fhome&x=a+b');

    expect(container.querySelector('.auth-footer a')?.getAttribute('href')).toBe(
      '/register?returnUrl=%2Fhome&x=a%20b',
    );
  });

  it('shows the submit label and stays enabled when not loading', () => {
    const { container } = render(false);
    const button = container.querySelector<HTMLButtonElement>('button.btn-primary')!;

    expect(button.disabled).toEqual(false);
    expect(button.textContent).toContain('Sign in');
    expect(container.querySelectorAll('app-loading-indicator')).toHaveLength(0);
  });

  it('hands the loading label to the indicator and disables the button while loading', () => {
    const { container } = render(true);
    const button = container.querySelector<HTMLButtonElement>('button.btn-primary')!;
    const indicators = button.querySelectorAll('app-loading-indicator');

    expect(button.disabled).toEqual(true);
    // The label reaches the indicator rather than the button's own text: the component draws it,
    // together with the dots that make the wait visibly a wait.
    expect(indicators).toHaveLength(1);
    expect(indicators[0].textContent).toEqual('Signing in');
    expect(indicators[0].querySelector('.loading-inline')).not.toBeNull();
  });

  it('renders the Google sign-in button and a divider when a client id is configured', () => {
    const { container } = render(false);

    expect(container.querySelectorAll('.auth-divider')).toHaveLength(1);
    expect(container.querySelectorAll('app-google-sign-in-button')).toHaveLength(1);
  });

  it('re-emits the Google button login as googleLogin', async () => {
    const { on } = render(false);

    await userEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

    expect(on.onGoogleLogin).toHaveBeenCalledTimes(1);
  });

  it('does not render the confirm-password field on the login form', () => {
    const { container } = render(false);

    expect(container.querySelector('#confirmPassword')).toBeNull();
  });

  it('renders the confirm-password field when required', () => {
    const { container } = renderRegister();

    expect(container.querySelector('#confirmPassword')).not.toBeNull();
  });

  it('shows an error when the confirmation does not match', async () => {
    const { container } = renderRegister();

    await userEvent.type(field(container, 'password'), 'Password1');
    await userEvent.type(field(container, 'confirmPassword'), 'Different1');
    await userEvent.tab();

    expect(container.textContent).toContain('Passwords do not match');
  });

  it('emits only email and password (not the confirmation) when they match', async () => {
    const { container, on } = renderRegister();

    await userEvent.type(field(container, 'email'), 'manager@example.com');
    await userEvent.type(field(container, 'password'), 'Password1');
    await userEvent.type(field(container, 'confirmPassword'), 'Password1');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(on.onFormSubmit).toHaveBeenCalledTimes(1);
    expect(on.onFormSubmit).toHaveBeenCalledWith({
      email: 'manager@example.com',
      password: 'Password1',
    });
  });

  it('shows the password requirements checklist on the register form', () => {
    const { container } = renderRegister();

    expect(container.querySelectorAll('app-password-requirements')).toHaveLength(1);
  });

  it('does not show the password requirements checklist on the login form', () => {
    const { container } = render(false);

    expect(container.querySelectorAll('app-password-requirements')).toHaveLength(0);
  });

  it('does not submit when the password does not meet the policy', async () => {
    const { container, on } = renderRegister();

    await userEvent.type(field(container, 'email'), 'manager@example.com');
    // Eight lowercase letters: satisfies length but misses the uppercase and number rules.
    await userEvent.type(field(container, 'password'), 'weakpass');
    await userEvent.type(field(container, 'confirmPassword'), 'weakpass');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(on.onFormSubmit).not.toHaveBeenCalled();
  });
});

describe('AuthForm Facebook button visibility', () => {
  const originalFacebookAppId = environment.facebookAppId;
  const originalFacebookLoginEnabled = environment.facebookLoginEnabled;

  afterEach(() => {
    environment.facebookAppId = originalFacebookAppId;
    environment.facebookLoginEnabled = originalFacebookLoginEnabled;
    // The button loads Facebook's SDK once it renders; nothing in jsdom fetches it.
    document.head
      .querySelectorAll('script[src*="connect.facebook.net"]')
      .forEach((s) => s.remove());
    delete (window as { fbAsyncInit?: unknown }).fbAsyncInit;
  });

  it('renders the Facebook button when an app id is set and the toggle is enabled', () => {
    environment.facebookAppId = 'test-facebook-app-id';
    environment.facebookLoginEnabled = true;

    const { container } = render(false);

    expect(container.querySelectorAll('app-facebook-sign-in-button')).toHaveLength(1);
  });

  it('hides the Facebook button when the toggle is disabled even if an app id is set', () => {
    environment.facebookAppId = 'test-facebook-app-id';
    environment.facebookLoginEnabled = false;

    const { container } = render(false);

    expect(container.querySelectorAll('app-facebook-sign-in-button')).toHaveLength(0);
  });
});

describe('AuthForm without a social sign-in', () => {
  const originalGoogleClientId = environment.googleClientId;

  afterEach(() => {
    environment.googleClientId = originalGoogleClientId;
  });

  it('draws neither the divider nor the social row', () => {
    environment.googleClientId = '';

    const { container } = render(false);

    expect(container.querySelector('.auth-divider')).toBeNull();
    expect(container.querySelector('.auth-social')).toBeNull();
  });
});

/**
 * When each field's errors show, as Signal Forms decides it: not while typing into an untouched
 * field, from the moment the focus leaves it, and on every field at once when the form is sent.
 */
describe('AuthForm error timing', () => {
  it('shows nothing before a field is touched, however wrong its value', async () => {
    const { container } = renderRegister();

    await userEvent.type(field(container, 'email'), 'not-an-email');

    expect(errorsUnder(container, 'email')).toEqual([]);
    expect(field(container, 'email').classList.contains('invalid')).toBe(false);
  });

  it('shows the email errors once the focus leaves the field, and follows the typing after', async () => {
    const { container } = renderRegister();

    await userEvent.click(field(container, 'email'));
    await userEvent.tab();
    expect(errorsUnder(container, 'email')).toEqual(['Email is required.']);
    expect(field(container, 'email').classList.contains('invalid')).toBe(true);

    await userEvent.type(field(container, 'email'), 'a');
    expect(errorsUnder(container, 'email')).toEqual(['Enter a valid email address.']);

    await userEvent.type(field(container, 'email'), '@b.co');
    expect(errorsUnder(container, 'email')).toEqual([]);
    expect(field(container, 'email').classList.contains('invalid')).toBe(false);
  });

  it('says an address over 254 characters is too long, after saying it is not valid', () => {
    const { container } = renderRegister();
    const email = field(container, 'email');

    // The maxlength attribute stops typing at 254; a pasted or filled value is not cut.
    fireEvent.change(email, { target: { value: `${'a'.repeat(250)}@b.co` } });
    fireEvent.blur(email);

    expect(email.maxLength).toBe(254);
    expect(errorsUnder(container, 'email')).toEqual([
      'Enter a valid email address.',
      'Email is too long.',
    ]);
  });

  it('shows the password errors on blur, keeping the policy for the checklist alone', async () => {
    const { container } = renderRegister();
    const password = field(container, 'password');

    await userEvent.click(password);
    await userEvent.tab();
    expect(errorsUnder(container, 'password')).toEqual(['Password is required.']);

    await userEvent.type(password, 'weakpass');
    // The policy is broken, which marks the field invalid, but the checklist says why.
    expect(errorsUnder(container, 'password')).toEqual([]);
    expect(password.classList.contains('invalid')).toBe(true);

    await userEvent.type(password, 'A1');
    expect(password.classList.contains('invalid')).toBe(false);
  });

  it('says a password over 72 characters is too long', () => {
    const { container } = render(false);
    const password = field(container, 'password');

    fireEvent.change(password, { target: { value: 'a'.repeat(73) } });
    fireEvent.blur(password);

    expect(password.maxLength).toBe(72);
    expect(errorsUnder(container, 'password')).toEqual(['Password must be at most 72 characters.']);
  });

  it('asks for the confirmation on blur, then checks it against the password', async () => {
    const { container } = renderRegister();
    const confirm = field(container, 'confirmPassword');

    await userEvent.click(confirm);
    await userEvent.tab();
    expect(errorsUnder(container, 'confirmPassword')).toEqual(['Please confirm your password.']);

    await userEvent.type(field(container, 'password'), 'Password1');
    await userEvent.type(confirm, 'Password2');
    expect(errorsUnder(container, 'confirmPassword')).toEqual(['Passwords do not match.']);

    // A change to the password is checked against the confirmation too.
    await userEvent.clear(field(container, 'password'));
    await userEvent.type(field(container, 'password'), 'Password2');
    expect(errorsUnder(container, 'confirmPassword')).toEqual([]);
  });

  it('touches every field when the form is sent, and sends nothing', async () => {
    const { container, on } = renderRegister();

    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(errorsUnder(container, 'email')).toEqual(['Email is required.']);
    expect(errorsUnder(container, 'password')).toEqual(['Password is required.']);
    expect(errorsUnder(container, 'confirmPassword')).toEqual(['Please confirm your password.']);
    expect(on.onFormSubmit).not.toHaveBeenCalled();
  });

  it('marks the fields as Signal Forms does: a name per form, required and maxlength', () => {
    const { container } = renderRegister();
    const name = field(container, 'email').name;

    expect(name).toMatch(/^ng\.form\d+\.email$/);
    const form = name.slice(0, -'.email'.length);
    expect(field(container, 'password').name).toBe(`${form}.password`);
    expect(field(container, 'confirmPassword').name).toBe(`${form}.confirmPassword`);
    expect(field(container, 'email').required).toBe(true);
    expect(field(container, 'password').required).toBe(true);
    expect(field(container, 'confirmPassword').required).toBe(false);
    expect(field(container, 'confirmPassword').hasAttribute('maxlength')).toBe(false);
  });

  // /register is prerendered, so its form is on screen before the page's scripts run. Sent by the
  // browser then, it went as a GET with every named field in the address, the password too.
  it('is sent by the page alone: the browser has no way to send it, and its default is stopped', async () => {
    const { container, on } = render(false);
    const form = container.querySelector('form')!;

    // Outside a <dialog>, a form sent with method="dialog" goes nowhere.
    expect(form.getAttribute('method')).toBe('dialog');

    await userEvent.type(field(container, 'email'), 'manager@example.com');
    await userEvent.type(field(container, 'password'), 'anything');
    expect(fireEvent.submit(form)).toBe(false);
    expect(on.onFormSubmit).toHaveBeenCalledOnce();
  });

  it('sends the sign-in form on Enter once both fields hold something', async () => {
    const { container, on } = render(false);

    await userEvent.type(field(container, 'email'), 'manager@example.com');
    await userEvent.type(field(container, 'password'), 'anything{Enter}');

    expect(on.onFormSubmit).toHaveBeenCalledWith({
      email: 'manager@example.com',
      password: 'anything',
    });
  });
});

describe('AuthForm links', () => {
  it('offers the forgotten-password page with the query kept, when asked to', () => {
    const { container } = renderForm(
      { showForgotPasswordLink: true },
      '/login?returnUrl=%2Fprojections',
    );

    expect(container.querySelector('.auth-forgot a')?.getAttribute('href')).toBe(
      '/forgot-password?returnUrl=%2Fprojections',
    );
  });

  it('leaves the forgotten-password link out unless asked', () => {
    const { container } = render(false);

    expect(container.querySelector('.auth-forgot')).toBeNull();
  });

  it('keeps the title on the host, where a browser shows it as the tooltip', () => {
    const { container } = render(false);

    expect(container.querySelector('app-auth-form')?.getAttribute('title')).toBe('Sign in');
  });

  it('shows the page error above the button', () => {
    const { container } = renderForm({ errorMessage: 'Invalid email or password.' });

    expect(container.querySelector('form .error-banner')?.textContent).toBe(
      'Invalid email or password.',
    );
  });
});

describe('AuthForm fields', () => {
  // Signal Forms sets the property only; a controlled React input would copy each keystroke,
  // a password included, into the attribute.
  it('keeps what is typed out of the value attribute', async () => {
    const { container } = renderRegister();

    await userEvent.type(field(container, 'email'), 'manager@example.com');
    await userEvent.type(field(container, 'password'), 'Password1');
    await userEvent.type(field(container, 'confirmPassword'), 'Password1');

    expect(container.querySelectorAll('input[value]')).toHaveLength(0);
    expect(field(container, 'password').value).toBe('Password1');
  });
});
