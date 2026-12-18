import { act, fireEvent, render as renderDialog, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { AccountResponse } from '../../../src/app/api/models/account-response';
import type { ShareLinkResponse } from '../../../src/app/api/models/share-link-response';
import type { SharedPlayer } from '../../../src/app/api/models/shared-player';
import { account } from '../../app-services';
import { HttpError } from '../../http/http-error';
import { loadTooltips } from '../tooltip/tooltip';

// Angular's share-dialog.spec.ts (draft-projection/share-dialog), case for case. What Angular's
// spec reads off the component (the share, whether a name is needed, whether it can publish) is
// read here off the dialog, and `publish()` is the press of Create link.

const api = vi.hoisted(() => ({ getShare: vi.fn(), shareProjection: vi.fn() }));
vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  getShare: api.getShare,
  shareProjection: api.shareProjection,
}));

const { ShareDialog } = await import('./share-dialog');

describe('ShareDialog', () => {
  const players: SharedPlayer[] = [
    {
      playerId: 1,
      name: 'Connor McDavid',
      type: 'skater',
      rank: 1,
      value: 412.5,
      stats: { utility: { gp: 82 }, scoring: { goals: 64 } },
    },
  ];

  const link: ShareLinkResponse = {
    token: 'abc123',
    shareUrl: 'https://slapstat.com/s/abc123',
    createdAt: '2026-08-01T10:00:00Z',
    updatedAt: '2026-08-01T10:00:00Z',
  };

  const named: AccountResponse = { email: 'owner@example.com', username: 'alex' };
  const nameless: AccountResponse = { email: 'owner@example.com' };

  let load: MockInstance<typeof account.load>;
  let setUsername: MockInstance<typeof account.setUsername>;

  const notShared = () => Promise.reject(new HttpError(404, '/api/v1/projections/p1/share'));

  beforeAll(async () => {
    await loadTooltips();
  });

  beforeEach(() => {
    api.getShare.mockReset().mockImplementation(notShared);
    api.shareProjection.mockReset().mockResolvedValue(link);
    load = vi.spyOn(account, 'load').mockResolvedValue(named);
    setUsername = vi.spyOn(account, 'setUsername').mockResolvedValue(named);
  });

  /** The dialog on p1, once the account and the share have both answered. */
  const render = async () => {
    const view = renderDialog(
      <ShareDialog projectionId="p1" players={players} onClosed={vi.fn()} />,
    );
    await waitFor(() => expect(view.container.querySelector('app-loading-indicator')).toBeNull());
    return view.container;
  };

  const createLink = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Create link' });
  const usernameField = () => screen.getByLabelText('Pick a username');

  it('offers to create a link when the projection has never been shared', async () => {
    const container = await render();

    expect(screen.queryByLabelText('Share link')).toBeNull();
    expect(container.textContent).toContain('Create link');
  });

  it('publishes straight away when the account already has a name', async () => {
    await render();

    await userEvent.click(createLink());

    expect(setUsername).not.toHaveBeenCalled();
    expect(api.shareProjection).toHaveBeenCalledWith('p1', players);
  });

  it('asks for a name first when the account has none', async () => {
    load.mockResolvedValue(nameless);

    const container = await render();

    expect(usernameField()).toBeTruthy();
    expect(container.textContent).toContain('Pick a username');
  });

  it('refuses to publish until the chosen name is a valid one', async () => {
    load.mockResolvedValue(nameless);
    await render();

    expect(createLink().disabled).toEqual(true);
    fireEvent.change(usernameField(), { target: { value: 'a b' } });
    expect(createLink().disabled).toEqual(true);
    fireEvent.change(usernameField(), { target: { value: 'beerleaguehero' } });
    expect(createLink().disabled).toEqual(false);
  });

  it('claims the name before publishing', async () => {
    load.mockResolvedValue(nameless);
    await render();
    fireEvent.change(usernameField(), { target: { value: 'beerleaguehero' } });

    await userEvent.click(createLink());

    expect(setUsername).toHaveBeenCalledWith('beerleaguehero');
    await waitFor(() => expect(api.shareProjection).toHaveBeenCalledWith('p1', players));
  });

  it('says so plainly when the name is already taken', async () => {
    load.mockResolvedValue(nameless);
    setUsername.mockRejectedValue(new HttpError(409, '/api/v1/account/username'));
    const container = await render();
    fireEvent.change(usernameField(), { target: { value: 'alex' } });

    await userEvent.click(createLink());

    await waitFor(() =>
      expect(container.querySelector('.share-error')?.textContent).toEqual(
        'That username is already taken. Choose another.',
      ),
    );
    expect(api.shareProjection).not.toHaveBeenCalled();
  });

  it('shows the existing link when the projection is already shared', async () => {
    api.getShare.mockResolvedValue(link);

    await render();

    expect(screen.getByLabelText<HTMLInputElement>('Share link').value).toEqual(
      'https://slapstat.com/s/abc123',
    );
  });

  it('copies the link and shows a check in place of the copy icon for a moment', async () => {
    api.getShare.mockResolvedValue(link);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const container = await render();
    const button = () => container.querySelector<HTMLButtonElement>('.copy-button')!;
    expect(button().getAttribute('aria-label')).toEqual('Copy link');

    vi.useFakeTimers();
    try {
      await act(async () => {
        button().click();
        await Promise.resolve();
      });

      expect(writeText).toHaveBeenCalledWith('https://slapstat.com/s/abc123');
      expect(button().getAttribute('aria-label')).toEqual('Link copied');

      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(button().getAttribute('aria-label')).toEqual('Copy link');
    } finally {
      vi.useRealTimers();
    }
  });
});
