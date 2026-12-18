import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { HttpError } from '../../http/http-error';
import { renderAt } from '../../testing/render-at';
import { auth } from '../auth';
import Register from './register';
import type { AuthResponse } from '../../session/session-store';

// Ported from src/app/auth/register/register.spec.ts, scenario for scenario; the sign-up itself,
// below them, is new: Angular's spec left it to the e2e suites.

describe('Register', () => {
  let rememberReturnUrl: MockInstance<typeof auth.rememberReturnUrl>;

  beforeEach(() => {
    rememberReturnUrl = vi.spyOn(auth, 'rememberReturnUrl').mockImplementation(() => {});
  });

  const subtitleFor = (query: string) =>
    renderAt(<Register />, `/register${query}`).container.querySelector('.auth-subtitle')
      ?.textContent;

  /**
   * The form now appears on a click somewhere else — a button on a shared projection — so it says
   * what that click was for. Without the line it reads as the site changing the subject.
   */
  it('says why a visitor sent here from a shared projection needs an account', () => {
    expect(subtitleFor('?reason=shared-board&returnUrl=%2Fs%2Fabc123%3Faction%3Ddraft')).toBe(
      'You need an account to save a copy of this projection.',
    );
  });

  it('says nothing extra to someone who came to the form on purpose', () => {
    expect(subtitleFor('')).toBeUndefined();
  });

  /** The value rides on a URL anyone can edit, so only the reasons the form knows are shown. */
  it('ignores a reason it does not recognise', () => {
    expect(subtitleFor('?reason=you-have-won-a-prize')).toBeUndefined();
  });

  it('hands the return URL to AuthService, which holds it across the hop to Google', () => {
    subtitleFor('?returnUrl=%2Fs%2Fabc123%3Faction%3Dprojection');

    expect(rememberReturnUrl).toHaveBeenCalledWith('/s/abc123?action=projection');
  });

  describe('signing up', () => {
    async function fillIn(container: HTMLElement) {
      await userEvent.type(container.querySelector('#email')!, 'manager@example.com');
      await userEvent.type(container.querySelector('#password')!, 'Password1');
      await userEvent.type(container.querySelector('#confirmPassword')!, 'Password1');
      await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    }

    it('creates the account with the email and password, busy until the answer comes', async () => {
      let answer!: (value: AuthResponse) => void;
      const register = vi
        .spyOn(auth, 'register')
        .mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const { container } = renderAt(<Register />, '/register');

      await fillIn(container);

      expect(register).toHaveBeenCalledExactlyOnceWith({
        email: 'manager@example.com',
        password: 'Password1',
      });
      const button = container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      expect(button.disabled).toBe(true);
      expect(button.textContent).toBe('Creating account');

      await act(async () =>
        answer({
          token: 't',
          expiresInSeconds: 900,
          refreshExpiresInSeconds: 2592000,
          admin: false,
          emailVerified: false,
        }),
      );

      expect(button.disabled).toBe(false);
    });

    it('says the account could not be created when the BFF refuses it', async () => {
      vi.spyOn(auth, 'register').mockRejectedValue(new HttpError(409, '/api/v1/auth/register'));
      const { container } = renderAt(<Register />, '/register');

      await fillIn(container);

      expect(container.querySelector('.error-banner')?.textContent).toBe(
        'Could not create your account. Check your details and try again.',
      );
    });

    it('keeps the query on the way to signing in instead', () => {
      const { container } = renderAt(<Register />, '/register?reason=shared-board');

      expect(container.querySelector('.auth-footer a')?.getAttribute('href')).toBe(
        '/login?reason=shared-board',
      );
      expect(container.querySelector('.auth-forgot')).toBeNull();
    });
  });
});
