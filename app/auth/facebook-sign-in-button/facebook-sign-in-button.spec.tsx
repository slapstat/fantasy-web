import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../src/environments/environment';
import { FacebookSignInButton } from './facebook-sign-in-button';

// Ported from src/app/auth/facebook-sign-in-button/facebook-sign-in-button.spec.ts; the SDK and
// login scenarios after the first are new.

type FacebookWindow = Window & { FB?: unknown; fbAsyncInit?: () => void };

describe('FacebookSignInButton', () => {
  const originalAppId = environment.facebookAppId;

  afterEach(() => {
    environment.facebookAppId = originalAppId;
    document.head
      .querySelectorAll('script[src*="connect.facebook.net"]')
      .forEach((s) => s.remove());
    delete (window as FacebookWindow).FB;
    delete (window as FacebookWindow).fbAsyncInit;
  });

  it('does not render the button until a Facebook App ID is configured', () => {
    environment.facebookAppId = '';
    const { container } = render(<FacebookSignInButton onAccessToken={vi.fn()} />);

    expect(container.querySelector('.fb-sign-in-btn')).toBeNull();
    expect(document.head.querySelector('script[src*="connect.facebook.net"]')).toBeNull();
  });

  it('loads the SDK once rendered and initialises it with the app id when it arrives', () => {
    environment.facebookAppId = 'test-facebook-app-id';
    render(<FacebookSignInButton onAccessToken={vi.fn()} />);

    const script = document.head.querySelector<HTMLScriptElement>(
      'script[src="https://connect.facebook.net/en_US/sdk.js"]',
    );
    expect(script).not.toBeNull();
    expect(script!.async).toBe(true);
    expect(script!.defer).toBe(true);

    const init = vi.fn();
    (window as FacebookWindow).FB = { init, login: vi.fn() };
    (window as FacebookWindow).fbAsyncInit!();

    expect(init).toHaveBeenCalledWith({
      appId: 'test-facebook-app-id',
      cookie: false,
      xfbml: false,
      version: 'v21.0',
    });
  });

  it('asks Facebook for the email, busy until it answers, and hands on the access token', async () => {
    environment.facebookAppId = 'test-facebook-app-id';
    let answer: (response: { authResponse?: { accessToken: string } }) => void = () => {};
    const login = vi.fn((callback: typeof answer) => {
      answer = callback;
    });
    (window as FacebookWindow).FB = { init: vi.fn(), login };
    const onAccessToken = vi.fn();
    render(<FacebookSignInButton onAccessToken={onAccessToken} />);
    const button = screen.getByRole('button', { name: 'Continue with Facebook' });

    await userEvent.click(button);

    expect(login).toHaveBeenCalledWith(expect.any(Function), { scope: 'email' });
    expect((button as HTMLButtonElement).disabled).toBe(true);

    act(() => answer({ authResponse: { accessToken: 'fb-token' } }));

    expect(onAccessToken).toHaveBeenCalledWith('fb-token');
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it('hands on nothing when the visitor closes Facebook without signing in', async () => {
    environment.facebookAppId = 'test-facebook-app-id';
    (window as FacebookWindow).FB = {
      init: vi.fn(),
      login: (callback: (response: object) => void) => callback({}),
    };
    const onAccessToken = vi.fn();
    render(<FacebookSignInButton onAccessToken={onAccessToken} />);

    await userEvent.click(screen.getByRole('button', { name: 'Continue with Facebook' }));

    expect(onAccessToken).not.toHaveBeenCalled();
  });

  it("hands on nothing once the button is gone, as Angular drops a destroyed one's output", async () => {
    environment.facebookAppId = 'test-facebook-app-id';
    let answer: (response: { authResponse?: { accessToken: string } }) => void = () => {};
    (window as FacebookWindow).FB = {
      init: vi.fn(),
      login: (callback: typeof answer) => {
        answer = callback;
      },
    };
    const onAccessToken = vi.fn();
    const { unmount } = render(<FacebookSignInButton onAccessToken={onAccessToken} />);
    await userEvent.click(screen.getByRole('button', { name: 'Continue with Facebook' }));

    unmount();
    answer({ authResponse: { accessToken: 'fb-token' } });

    expect(onAccessToken).not.toHaveBeenCalled();
  });
});
