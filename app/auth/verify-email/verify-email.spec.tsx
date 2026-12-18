import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { renderAt } from '../../testing/render-at';
import { auth } from '../auth';
import VerifyEmail from './verify-email';

// Ported from src/app/auth/verify-email/verify-email.spec.ts, scenario for scenario; the last one
// is new.

describe('VerifyEmail', () => {
  let verifyEmail: MockInstance<typeof auth.verifyEmail>;

  beforeEach(() => {
    verifyEmail = vi.spyOn(auth, 'verifyEmail').mockResolvedValue(undefined);
  });

  const page = (token: string) =>
    renderAt(<VerifyEmail />, token ? `/verify-email?token=${token}` : '/verify-email');

  const title = (container: HTMLElement) => container.querySelector('.auth-title')?.textContent;

  it('verifies the token on load and shows the success state', async () => {
    const { container, findByText } = page('verify-token');

    expect(verifyEmail).toHaveBeenCalledWith('verify-token');
    await findByText('Email verified');
    expect(title(container)).toContain('Email verified');
  });

  it('shows a failure state when the token is rejected', async () => {
    verifyEmail.mockRejectedValueOnce(new Error('invalid'));
    const { container, findByText } = page('bad-token');

    await findByText('Verification failed');
    expect(title(container)).toContain('Verification failed');
  });

  it('shows an invalid-link message and verifies nothing when the token is missing', () => {
    const { container } = page('');

    expect(verifyEmail).not.toHaveBeenCalled();
    expect(title(container)).toContain('Invalid link');
  });

  it('spends the token once, though strict mode runs the page twice', async () => {
    const Stub = createRoutesStub([{ path: '/verify-email', Component: VerifyEmail }]);
    const { findByText } = render(
      <StrictMode>
        <Stub initialEntries={['/verify-email?token=verify-token']} />
      </StrictMode>,
    );

    await findByText('Email verified');
    expect(verifyEmail).toHaveBeenCalledOnce();
  });
});
