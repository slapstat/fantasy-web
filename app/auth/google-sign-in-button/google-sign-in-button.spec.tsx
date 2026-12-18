import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../src/environments/environment';
import { GoogleSignInButton } from './google-sign-in-button';

// Ported from src/app/auth/google-sign-in-button/google-sign-in-button.spec.ts; the last scenario
// is new.

describe('GoogleSignInButton', () => {
  const originalClientId = environment.googleClientId;

  afterEach(() => {
    environment.googleClientId = originalClientId;
  });

  it('renders the Google button when a client id is configured', () => {
    const { container } = render(<GoogleSignInButton onLogin={vi.fn()} />);
    const button = container.querySelector<HTMLButtonElement>('.google-btn');

    expect(button).toBeTruthy();
    expect(button!.textContent).toContain('Continue with Google');
  });

  it('emits login when the button is clicked', async () => {
    const onLogin = vi.fn();
    render(<GoogleSignInButton onLogin={onLogin} />);

    await userEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));

    expect(onLogin).toHaveBeenCalledTimes(1);
  });

  it('renders an empty host without a client id', () => {
    environment.googleClientId = '';
    const { container } = render(<GoogleSignInButton onLogin={vi.fn()} />);

    expect(container.querySelector('app-google-sign-in-button')?.innerHTML).toBe('');
  });
});
