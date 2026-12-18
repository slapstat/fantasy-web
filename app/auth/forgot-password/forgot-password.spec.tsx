import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { HttpError } from '../../http/http-error';
import { renderAt } from '../../testing/render-at';
import { auth } from '../auth';
import ForgotPassword from './forgot-password';

// Ported from src/app/auth/forgot-password/forgot-password.spec.ts, scenario for scenario; the
// ones after the third are new.

describe('ForgotPassword', () => {
  let forgotPassword: MockInstance<typeof auth.forgotPassword>;

  beforeEach(() => {
    forgotPassword = vi.spyOn(auth, 'forgotPassword').mockResolvedValue(undefined);
  });

  const send = async (container: HTMLElement, email: string) => {
    await userEvent.type(container.querySelector('#email')!, email);
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
  };

  it('renders the forgot-password heading', () => {
    const { container } = renderAt(<ForgotPassword />, '/forgot-password');

    expect(container.querySelector('.auth-title')?.textContent).toContain('Forgot password?');
  });

  it('sends a reset link for a valid email and shows the confirmation', async () => {
    const { container } = renderAt(<ForgotPassword />, '/forgot-password');

    await send(container, 'manager@example.com');

    expect(forgotPassword).toHaveBeenCalledWith('manager@example.com');
    expect(container.querySelector('.auth-title')?.textContent).toBe('Check your email');
  });

  it('does not send for an invalid email', async () => {
    const { container } = renderAt(<ForgotPassword />, '/forgot-password');

    await send(container, 'not-an-email');

    expect(forgotPassword).not.toHaveBeenCalled();
    expect(container.querySelector('.auth-title')?.textContent).toBe('Forgot password?');
    expect(container.querySelector('.field-error')?.textContent).toBe(
      'Enter a valid email address.',
    );
  });

  it('is busy while the link is being sent, and sends it only once', async () => {
    let answer!: () => void;
    forgotPassword.mockReturnValue(new Promise<void>((resolve) => (answer = resolve)));
    const { container } = renderAt(<ForgotPassword />, '/forgot-password');

    await send(container, 'manager@example.com');
    const form = container.querySelector('form')!;
    // A second send while the first is out, by Enter (the button is disabled by then).
    await act(async () => form.requestSubmit());

    const button = container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Sending reset link');
    expect(forgotPassword).toHaveBeenCalledOnce();
    await act(async () => answer());
    expect(container.querySelector('.auth-title')?.textContent).toBe('Check your email');
  });

  it('says so when the request fails, whatever the reason', async () => {
    forgotPassword.mockRejectedValue(new HttpError(503, '/api/v1/auth/password/forgot'));
    const { container } = renderAt(<ForgotPassword />, '/forgot-password');

    await send(container, 'manager@example.com');

    expect(container.querySelector('.error-banner')?.textContent).toBe(
      "Couldn't complete the request. Please try again.",
    );
  });

  it('keeps the query on its way back to signing in, before and after sending', async () => {
    const { container } = renderAt(<ForgotPassword />, '/forgot-password?returnUrl=%2Fhome');

    expect(container.querySelector('.auth-footer a')?.getAttribute('href')).toBe(
      '/login?returnUrl=%2Fhome',
    );
    await send(container, 'manager@example.com');
    expect(container.querySelector('.auth-footer a')?.getAttribute('href')).toBe(
      '/login?returnUrl=%2Fhome',
    );
  });

  // Angular's `@if` draws its first branch before an anchor and the form after it: Tab after
  // sending starts where the button was, past the confirmation (checked side by side in a browser).
  it('draws the confirmation before the place the form was', async () => {
    const { container } = renderAt(<ForgotPassword />, '/forgot-password');
    const card = container.querySelector('.auth-card')!;
    const anchor = card.querySelector(':scope > template')!;

    expect(anchor.nextElementSibling?.textContent).toBe('Forgot password?');
    await send(container, 'manager@example.com');

    expect(card.lastElementChild).toBe(anchor);
    expect(anchor.previousElementSibling?.matches('.auth-footer')).toBe(true);
  });
});
