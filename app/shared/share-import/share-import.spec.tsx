import { fireEvent, render as renderImport, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { shareTokenFrom } from '../../../src/app/shared/share-import/share-token';
import { HttpError } from '../../http/http-error';
import { notifications } from '../toast/notifications';

// Angular's share-import.spec.ts, case for case. What Angular's spec sets and reads on the
// component (the field, the hint, the busy flag) is typed and read on the form here.

const api = vi.hoisted(() => ({ followShare: vi.fn() }));
vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  followShare: api.followShare,
}));

const { ShareImport } = await import('./share-import');

describe('ShareImport', () => {
  const LINK = 'https://slapstat.com/s/aBc123_-xyz';
  let notifyError: MockInstance<typeof notifications.error>;
  const followed = vi.fn();

  beforeEach(() => {
    followed.mockReset();
    api.followShare.mockReset();
    api.followShare.mockResolvedValue({ projection: { id: 'i1' }, alreadyFollowed: false });
    notifyError = vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
  });

  const render = () => renderImport(<ShareImport onFollowed={followed} />).container;

  const field = () => screen.getByLabelText<HTMLInputElement>('Follow a shared projection');
  const hint = (container: HTMLElement) => container.querySelector('.import-hint');
  const button = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('button[type="submit"]')!;

  /** Pastes `link` into the field and presses Follow. */
  const follow = async (container: HTMLElement, link = LINK) => {
    fireEvent.change(field(), { target: { value: link } });
    await userEvent.click(button(container));
  };

  it('takes the token out of a pasted share link', () => {
    expect(shareTokenFrom('https://slapstat.com/s/aBc123_-xyz')).toEqual('aBc123_-xyz');
    expect(shareTokenFrom('  /s/aBc123_-xyz  ')).toEqual('aBc123_-xyz');
    expect(shareTokenFrom('aBc123_-xyz')).toEqual('aBc123_-xyz');
    expect(shareTokenFrom('https://example.com/nothing')).toBeNull();
    expect(shareTokenFrom('short')).toBeNull();
  });

  it('follows the pasted link and hands back the projection it followed', async () => {
    const container = render();

    await follow(container);

    expect(api.followShare).toHaveBeenCalledWith('aBc123_-xyz');
    await waitFor(() => expect(followed).toHaveBeenCalledWith({ id: 'i1' }));
    expect(field().value).toEqual('');
    expect(button(container).textContent?.trim()).toEqual('Follow');
    expect(hint(container)).toBeNull();
  });

  /**
   * One follow per link, so a link pasted twice is answered with the follow already held (200
   * rather than 201). The page takes the user to it either way; this only says why there is no
   * second one, and says it as a remark rather than as a refusal.
   */
  it('takes the user to the projection they already follow, with a note', async () => {
    api.followShare.mockResolvedValue({ projection: { id: 'i1' }, alreadyFollowed: true });
    const container = render();

    await follow(container);

    await waitFor(() => expect(followed).toHaveBeenCalledWith({ id: 'i1' }));
    expect(hint(container)?.textContent).toBeTruthy();
    expect(hint(container)?.classList).toContain('import-hint--note');
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("refuses a link to the user's own projection beside the field", async () => {
    api.followShare.mockRejectedValue(new HttpError(400, '/api/v1/projections/imports'));
    const container = render();

    await follow(container);

    await waitFor(() => expect(hint(container)?.textContent).toBeTruthy());
    expect(hint(container)?.classList).not.toContain('import-hint--note');
    expect(notifyError).not.toHaveBeenCalled();
  });

  /**
   * Pressing Follow used to submit the form to the browser instead of the component, which
   * navigated away and brought the page back on its first tab with nothing followed. The press
   * has to go through the DOM here: calling submit() directly is exactly what missed it.
   */
  it('follows on the button press, and lets the browser do nothing with it', () => {
    const container = render();
    fireEvent.change(field(), { target: { value: LINK } });

    const submitted = new Event('submit', { bubbles: true, cancelable: true });
    container.querySelector('form')!.dispatchEvent(submitted);

    expect(api.followShare).toHaveBeenCalledWith('aBc123_-xyz');
    expect(submitted.defaultPrevented).toEqual(true);
  });

  it('rejects something that is not a share link without calling the server', async () => {
    const container = render();

    await follow(container, 'https://example.com/nothing');

    expect(api.followShare).not.toHaveBeenCalled();
    expect(hint(container)?.textContent).toBeTruthy();
  });

  it("keeps the page's own button the only filled one", () => {
    const container = render();

    expect(button(container).classList).toContain('btn-secondary');
    expect(button(container).classList).not.toContain('btn-primary');
  });

  it('says so when the link has gone', async () => {
    api.followShare.mockRejectedValue(new HttpError(404, '/api/v1/projections/imports'));
    const container = render();

    await follow(container);

    await waitFor(() => expect(hint(container)?.textContent).toBeTruthy());
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('surfaces any other failure as a toast', async () => {
    api.followShare.mockRejectedValue(new Error('boom'));
    const container = render();

    await follow(container);

    await waitFor(() => expect(notifyError).toHaveBeenCalledOnce());
    expect(button(container).textContent?.trim()).toEqual('Follow');
  });
});
