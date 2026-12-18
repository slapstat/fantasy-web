import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '../../app-services';
import { SIGNED_OUT } from '../../session/session-store';
import { signIn } from '../../testing/session';
import UnverifiedBanner from './unverified-banner';

describe('UnverifiedBanner', () => {
  const resend = vi.fn<(email: string) => Promise<void>>(() => Promise.resolve());

  beforeEach(() => {
    resend.mockClear();
    signIn({ emailVerified: false }, 'manager@example.com');
  });

  it('shows the verify prompt when logged in and unverified', () => {
    const { container } = render(<UnverifiedBanner resend={resend} />);

    expect(container.querySelector('.unverified-banner__text')?.textContent).toContain(
      'verify your email',
    );
  });

  it('renders nothing when the email is verified', () => {
    signIn({ emailVerified: true }, 'manager@example.com');
    const { container } = render(<UnverifiedBanner resend={resend} />);

    expect(container.querySelectorAll('.unverified-banner')).toHaveLength(0);
  });

  it('renders nothing when the user is not logged in', () => {
    session.snapshot.set(SIGNED_OUT);
    const { container } = render(<UnverifiedBanner resend={resend} />);

    expect(container.querySelectorAll('.unverified-banner')).toHaveLength(0);
  });

  it('resends the verification email and shows the sent confirmation', async () => {
    const { container } = render(<UnverifiedBanner resend={resend} />);

    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(resend).toHaveBeenCalledWith('manager@example.com');
    expect(container.querySelector('.unverified-banner__text')?.textContent).toContain(
      'Verification email sent',
    );
  });

  it('says so when the email could not be sent, and offers it again', async () => {
    resend.mockRejectedValueOnce(new Error('down'));
    const { container } = render(<UnverifiedBanner resend={resend} />);

    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }));

    expect(container.querySelector('.unverified-banner__error')?.textContent).toBe(
      "Couldn't send the verification email.",
    );
    expect(screen.getByRole('button', { name: 'Resend email' })).not.toBeNull();
  });
});
