import { render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { renderAt } from '../../testing/render-at';
import { auth } from '../auth';
import GoogleCallback from './google-callback';
import type { AuthResponse } from '../../session/session-store';

// Ported from src/app/auth/google-callback/google-callback.spec.ts, scenario for scenario; where
// that spec read the component's error signal, this one reads the line the page draws from it.
// The last scenario is new.

/** What the BFF answers a sign-in with; the pages read none of it. */
const signedIn: AuthResponse = {
  token: 't',
  expiresInSeconds: 900,
  refreshExpiresInSeconds: 2592000,
  admin: false,
  emailVerified: true,
};

describe('GoogleCallback', () => {
  let completeGoogleLogin: MockInstance<typeof auth.completeGoogleLogin>;

  beforeEach(() => {
    completeGoogleLogin = vi.spyOn(auth, 'completeGoogleLogin');
  });

  const page = (query: string) => renderAt(<GoogleCallback />, `/auth/google/callback${query}`);
  const title = (container: HTMLElement) => container.querySelector('h1')?.textContent;
  const errorMessage = (container: HTMLElement) =>
    title(container) === 'Sign-in failed' ? container.querySelector('h1 + p')?.textContent : null;

  it('exchanges the code when code and state are present', () => {
    completeGoogleLogin.mockResolvedValue(signedIn);

    const { container } = page('?code=auth-code&state=st-1');

    expect(completeGoogleLogin).toHaveBeenCalledWith('auth-code', 'st-1');
    expect(errorMessage(container)).toEqual(null);
    expect(title(container)).toBe('Signing you in');
  });

  it('shows a cancellation message and does not exchange when the redirect was denied', () => {
    const { container } = page('?error=access_denied');

    expect(completeGoogleLogin).not.toHaveBeenCalled();
    expect(errorMessage(container)).toContain('cancelled');
  });

  it('shows an error and does not exchange when the code is missing', () => {
    const { container } = page('?state=st-1');

    expect(completeGoogleLogin).not.toHaveBeenCalled();
    expect(errorMessage(container)).toContain('failed');
  });

  it('surfaces an error when the exchange fails', async () => {
    completeGoogleLogin.mockRejectedValue(new Error('nope'));

    const { container, findByText } = page('?code=auth-code&state=st-1');

    await findByText('Sign-in failed');
    expect(errorMessage(container)).toContain('failed');
    expect(screen.getByRole('link', { name: 'Back to sign in' })?.getAttribute('href')).toBe(
      '/login',
    );
  });

  it('exchanges the code once, though strict mode runs the page twice', () => {
    completeGoogleLogin.mockResolvedValue(signedIn);
    const Stub = createRoutesStub([{ path: '/auth/google/callback', Component: GoogleCallback }]);

    render(
      <StrictMode>
        <Stub initialEntries={['/auth/google/callback?code=auth-code&state=st-1']} />
      </StrictMode>,
    );

    expect(completeGoogleLogin).toHaveBeenCalledOnce();
  });
});
