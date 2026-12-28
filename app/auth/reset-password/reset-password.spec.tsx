import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { HttpError } from '../../http/http-error';
import { renderAt } from '../../testing/render-at';
import { auth } from '../auth';
import ResetPassword from './reset-password';

// Ported from src/app/auth/reset-password/reset-password.spec.ts, scenario for scenario; the last
// one is new.

describe('ResetPassword', () => {
  let resetPassword: MockInstance<typeof auth.resetPassword>;

  beforeEach(() => {
    resetPassword = vi.spyOn(auth, 'resetPassword').mockResolvedValue(undefined);
  });

  const render = (token: string) =>
    renderAt(<ResetPassword />, token ? `/reset-password?token=${token}` : '/reset-password');

  const title = (container: HTMLElement) => container.querySelector('h1')?.textContent;

  async function reset(container: HTMLElement, password: string, confirmation: string) {
    await userEvent.type(container.querySelector('#password')!, password);
    await userEvent.type(container.querySelector('#confirmPassword')!, confirmation);
    await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
  }

  it('shows the form when a token is present', () => {
    const { container } = render('reset-token');

    expect(title(container)).toContain('Set a new password');
  });

  it('shows an invalid-link message when the token is missing', () => {
    const { container } = render('');

    expect(title(container)).toContain('Invalid link');
  });

  it('resets the password and shows the success state', async () => {
    const { container } = render('reset-token');

    await reset(container, 'Newsecret1', 'Newsecret1');

    expect(resetPassword).toHaveBeenCalledWith('reset-token', 'Newsecret1');
    expect(title(container)).toBe('Password updated');
  });

  // Angular's `@if`, `@else if` and `@else` each draw before an anchor of their own: Tab after
  // resetting starts where the button was, past "Go to sign in" (checked side by side in a
  // browser).
  it('draws the success state before the place the form was', async () => {
    const { container } = render('reset-token');
    const card = container.querySelector('[data-slot="card"]')!;
    const [first, second] = card.querySelectorAll(':scope > template');

    expect(first?.nextElementSibling).toBe(second);
    expect(second?.nextElementSibling?.textContent).toContain('Set a new password');
    await reset(container, 'Newsecret1', 'Newsecret1');

    expect(first?.previousElementSibling?.textContent).toBe('Go to sign in');
    expect(card.lastElementChild).toBe(second);
  });

  it('does not reset when passwords do not match', async () => {
    const { container } = render('reset-token');

    await reset(container, 'Newsecret1', 'Different1');

    expect(resetPassword).not.toHaveBeenCalled();
    expect(title(container)).toBe('Set a new password');
  });

  it('does not reset when the password does not meet the policy', async () => {
    const { container } = render('reset-token');

    // Matching confirmation, but the password misses the uppercase and number rules.
    await reset(container, 'weakpass', 'weakpass');

    expect(resetPassword).not.toHaveBeenCalled();
    expect(title(container)).toBe('Set a new password');
  });

  it('says the link has expired when the BFF refuses it', async () => {
    resetPassword.mockRejectedValue(new HttpError(400, '/api/v1/auth/password/reset'));
    const { container } = render('reset-token');

    await reset(container, 'Newsecret1', 'Newsecret1');

    expect(container.querySelector('[data-slot="alert"]')?.textContent).toBe(
      'This reset link is invalid or has expired. Request a new one.',
    );
  });
});
