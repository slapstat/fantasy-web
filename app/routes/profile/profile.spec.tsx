import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { AccountResponse } from '../../../src/app/api/models/account-response';
import type { AvatarCrop } from '../../../src/app/models/avatar-crop';
import { UnreadableImageError } from '../../../src/app/services/avatar-image';
import { account } from '../../app-services';
import { HttpError } from '../../http/http-error';
import { renderAt } from '../../testing/render-at';
import type { AvatarCropDialogProps } from './avatar-crop-dialog';

// Angular's profile.spec.ts, case for case. Its mocked `AvatarCropDialogComponent` is a stand-in
// here too, which records what the page hands the dialog and lets a spec answer for it.

const mocks = vi.hoisted(() => ({
  prepare: vi.fn(),
  signOutEverywhere: vi.fn(),
  dialog: null as AvatarCropDialogProps | null,
}));

vi.mock('../../../src/app/services/avatar-image', async (original) => ({
  ...(await original<typeof import('../../../src/app/services/avatar-image')>()),
  prepareAvatarImage: mocks.prepare,
}));
vi.mock('../../app-services', async (original) => ({
  ...(await original<typeof import('../../app-services')>()),
  signOutEverywhere: mocks.signOutEverywhere,
}));
vi.mock('./avatar-crop-dialog', () => ({
  AvatarCropDialog: (props: AvatarCropDialogProps) => {
    mocks.dialog = props;
    return <div role="dialog" />;
  },
}));

const { default: Profile } = await import('./profile');

describe('Profile', () => {
  const named: AccountResponse = { email: 'owner@example.com', username: 'alex' };
  const picked = new File([new Uint8Array([1, 2, 3])], 'me.png', { type: 'image/png' });
  const prepared = new Blob([new Uint8Array([4, 5, 6])], { type: 'image/jpeg' });
  /** What the dialog hands back: the square the user placed on the picked file. */
  const placed: AvatarCrop = { x: 120, y: 0, side: 533 };

  let load: MockInstance<typeof account.load>;
  let setUsername: MockInstance<typeof account.setUsername>;
  let setAvatar: MockInstance<typeof account.setAvatar>;
  let removeAvatar: MockInstance<typeof account.removeAvatar>;

  const setAvatarUrl = (avatarUrl: string | null) =>
    account.snapshot.set({ account: null, username: 'alex', avatarUrl });

  beforeEach(() => {
    mocks.prepare.mockReset().mockResolvedValue(prepared);
    mocks.signOutEverywhere.mockReset().mockResolvedValue(undefined);
    mocks.dialog = null;
    setAvatarUrl(null);
    load = vi.spyOn(account, 'load').mockResolvedValue(named);
    setUsername = vi.spyOn(account, 'setUsername').mockResolvedValue(named);
    setAvatar = vi.spyOn(account, 'setAvatar').mockResolvedValue(undefined);
    removeAvatar = vi.spyOn(account, 'removeAvatar').mockResolvedValue(undefined);
  });

  afterEach(() => {
    account.snapshot.set({ account: null, username: null, avatarUrl: null });
  });

  /** The page at /profile (with `hash`), once the account has loaded. */
  const render = async (hash = '') => {
    const view = renderAt(<Profile />, '/profile' + hash);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Profile' })).toBeTruthy());
    return view.container;
  };

  const pick = (container: HTMLElement, file: File | null) => {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: file ? [file] : [] });
    fireEvent.change(input);
  };

  const text = (container: HTMLElement) => container.textContent.replace(/\s+/g, ' ');

  const cropDialog = (container: HTMLElement) => container.querySelector('[role="dialog"]');

  /** Places the square the dialog would have placed, and presses its Save. */
  const place = async (crop: AvatarCrop = placed) => {
    act(() => mocks.dialog?.onConfirmed(crop));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalled());
  };

  /**
   * What a failed upload says. It is handed to the dialog rather than drawn on the page, so the
   * user keeps the square they placed and can press Save again.
   */
  const dialogError = () => mocks.dialog?.saveError;

  /**
   * The account menu's "Set a username" link lands on #username, and the page is expected to put
   * the caret in the field: the account loads first, so the field is not there to jump to on
   * arrival.
   */
  it('puts the caret in the username field when sent to it by fragment', async () => {
    const container = await render('#username');

    await waitFor(() =>
      expect(document.activeElement).toEqual(container.querySelector('#profile-username')),
    );
  });

  it('leaves the caret alone when it was not sent to the username field', async () => {
    const container = await render();

    expect(document.activeElement).not.toEqual(container.querySelector('#profile-username'));
  });

  it('offers to upload a picture while the account has none', async () => {
    const container = await render();

    expect(text(container)).toContain('Upload picture');
    expect(text(container)).not.toContain('Remove');
    expect(container.querySelector('[data-slot="avatar"]')?.textContent?.trim()).toEqual('A');
  });

  /**
   * A picked file used to go straight up, cropped from its middle. The middle of a photo is not
   * where the subject of one is, and the square is all that is ever stored, so the placing happens
   * before the upload and nothing is sent until the user has seen it.
   */
  it('opens the crop dialog on the picked file and uploads nothing yet', async () => {
    const container = await render();

    pick(container, picked);

    expect(cropDialog(container)).not.toBeNull();
    expect(mocks.dialog?.file).toBe(picked);
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(setAvatar).not.toHaveBeenCalled();
  });

  it('uploads the square the user placed, and closes the dialog once it lands', async () => {
    const container = await render();

    pick(container, picked);
    await place();

    expect(mocks.prepare).toHaveBeenCalledWith(picked, placed);
    await waitFor(() => expect(setAvatar).toHaveBeenCalledWith(prepared));
    await waitFor(() => expect(cropDialog(container)).toBeNull());
    expect(container.querySelector('[data-slot="field-error"]')).toBeNull();
    // Not uploading any more: the picture's buttons are live again.
    expect(screen.getByRole('button', { name: 'Upload picture' })).toHaveProperty(
      'disabled',
      false,
    );
  });

  it('uploads nothing when the dialog is closed without saving', async () => {
    const container = await render();

    pick(container, picked);
    act(() => mocks.dialog?.onClosed());

    expect(cropDialog(container)).toBeNull();
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(setAvatar).not.toHaveBeenCalled();
  });

  /**
   * The formats are no longer listed under the button, so this message is the only place the
   * page names them — and it has to arrive on the pick, not from a dialog opened on a picture
   * that would never appear in it.
   */
  it('names the formats it takes when the picked file is not one of them', async () => {
    const container = await render();

    pick(container, new File(['GIF89a'], 'me.gif', { type: 'image/gif' }));

    expect(cropDialog(container)).toBeNull();
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(text(container)).toContain('Unsupported file format. Use a PNG, JPEG, or WebP image.');
  });

  it('says so when the dialog cannot draw the file at all', async () => {
    const container = await render();

    pick(container, picked);
    act(() => mocks.dialog?.onUnreadable());

    expect(cropDialog(container)).toBeNull();
    expect(setAvatar).not.toHaveBeenCalled();
    expect(text(container)).toContain('That file could not be read as an image');
  });

  it('says so when the file cannot be decoded at the moment it is saved', async () => {
    mocks.prepare.mockRejectedValue(new UnreadableImageError());
    const container = await render();

    pick(container, picked);
    await place();

    expect(setAvatar).not.toHaveBeenCalled();
    await waitFor(() => expect(dialogError()).toContain('That file could not be read as an image'));
    expect(cropDialog(container)).not.toBeNull();
  });

  it('no longer spends a line of help text on the formats it takes', async () => {
    const container = await render();

    expect(text(container)).not.toContain('cropped to a square');
  });

  it('reports an upload the server refused without closing the dialog on it', async () => {
    setAvatar.mockRejectedValue(new HttpError(400, '/api/v1/account/avatar'));
    const container = await render();

    pick(container, picked);
    await place();

    await waitFor(() => expect(dialogError()).toContain("Couldn't save your picture"));
    expect(cropDialog(container)).not.toBeNull();
    expect(mocks.dialog?.saving).toEqual(false);
  });

  it('blames the connection rather than the picture when the server is unreachable', async () => {
    setAvatar.mockRejectedValue(new HttpError(0, '/api/v1/account/avatar'));
    const container = await render();

    pick(container, picked);
    await place();

    await waitFor(() => expect(dialogError()).toContain("can't reach the server"));
  });

  it('does nothing when the picker is dismissed without a file', async () => {
    const container = await render();

    pick(container, null);

    expect(cropDialog(container)).toBeNull();
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(setAvatar).not.toHaveBeenCalled();
  });

  it('shows the picture and offers to change or remove it once there is one', async () => {
    // jsdom loads no images, and the avatar shows its picture only once it has loaded.
    const loads = vi
      .spyOn(window.Image.prototype as HTMLImageElement, 'src', 'set')
      .mockImplementation(function (this: HTMLImageElement) {
        queueMicrotask(() => this.onload?.(new Event('load')));
      });
    setAvatarUrl('blob:http://localhost/avatar');
    const container = await render();

    expect(text(container)).toContain('Change picture');
    expect(text(container)).toContain('Remove');
    const picture = await screen.findByRole('img', { name: 'alex' });
    expect(picture.getAttribute('src')).toEqual('blob:http://localhost/avatar');
    loads.mockRestore();
  });

  it('removes the picture', async () => {
    setAvatarUrl('blob:http://localhost/avatar');
    const container = await render();

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(removeAvatar).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Remove' })).toHaveProperty('disabled', false),
    );
    expect(container.querySelector('[data-slot="field-error"]')).toBeNull();
  });

  it('reports a removal that failed', async () => {
    setAvatarUrl('blob:http://localhost/avatar');
    removeAvatar.mockRejectedValue(new HttpError(502, '/api/v1/account/avatar'));
    const container = await render();

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(text(container)).toContain("can't reach the server"));
  });

  it('still saves the username', async () => {
    const container = await render();
    const field = container.querySelector<HTMLInputElement>('#profile-username')!;

    fireEvent.change(field, { target: { value: 'newname' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(setUsername).toHaveBeenCalledWith('newname');
    await waitFor(() => expect(text(container)).toContain('Saved'));
  });

  describe('the username rule', () => {
    const usernameField = (container: HTMLElement) =>
      container.querySelector<HTMLInputElement>('#profile-username')!;

    const type = (container: HTMLElement, value: string) =>
      fireEvent.change(usernameField(container), { target: { value } });

    const leave = (container: HTMLElement) => fireEvent.blur(usernameField(container));

    const RULE =
      'Username must be 3–20 characters and may contain only letters, numbers, and underscores.';

    /**
     * The card's heading says "Username" already, so drawing the label too said it twice. It is
     * kept in the markup regardless: it is what names the field for a screen reader.
     */
    it('keeps the field labelled without drawing the word a second time', async () => {
      const container = await render();
      const label = container.querySelector<HTMLLabelElement>('label[for="profile-username"]')!;

      expect(label.textContent?.trim()).toEqual('Username');
      expect(label.className).toContain('sr-only');
    });

    it('says nothing about the rule until one is broken', async () => {
      const container = await render();

      expect(text(container)).not.toContain(RULE);
    });

    it('holds its tongue while a short name is still being typed', async () => {
      const container = await render();

      type(container, 'al');

      expect(text(container)).not.toContain(RULE);
    });

    it('states the rule once a name that breaks it is left', async () => {
      const container = await render();

      type(container, 'al');
      leave(container);

      expect(text(container)).toContain(RULE);
      expect(usernameField(container).getAttribute('aria-invalid')).toEqual('true');
      expect(usernameField(container).getAttribute('aria-describedby')).toEqual(
        'profile-username-error',
      );
    });

    it('says it for a name with a character the rule does not allow', async () => {
      const container = await render();

      type(container, 'alex smith');
      leave(container);

      expect(text(container)).toContain(RULE);
    });

    it('drops it again as soon as the name is corrected', async () => {
      const container = await render();

      type(container, 'al');
      leave(container);
      expect(text(container)).toContain(RULE);

      type(container, 'alex');

      expect(text(container)).not.toContain(RULE);
      expect(usernameField(container).getAttribute('aria-invalid')).toBeNull();
    });

    /** An empty field is a name not filled in yet, not a wrong one. */
    it('stays quiet for a field cleared back to empty', async () => {
      const container = await render();

      type(container, 'al');
      leave(container);
      type(container, '');

      expect(text(container)).not.toContain(RULE);
    });
  });

  describe('signing out everywhere', () => {
    const button = () => screen.getByRole('button', { name: 'Sign out everywhere' });

    it('revokes every session when asked', async () => {
      await render();

      await userEvent.click(button());

      expect(mocks.signOutEverywhere).toHaveBeenCalledTimes(1);
    });

    it('says the account is still signed in when the revoke fails', async () => {
      mocks.signOutEverywhere.mockRejectedValue(
        new HttpError(400, '/api/v1/account/sessions/revoke'),
      );
      const container = await render();

      await userEvent.click(button());

      await waitFor(() => expect(text(container)).toContain("You're still signed in."));
      expect(button()).toHaveProperty('disabled', false);
    });
  });

  // Not in Angular's spec: the load its ngOnInit makes, and the retry on its error state.
  it('says the profile would not load, and loads it again on Try again', async () => {
    load.mockRejectedValueOnce(new HttpError(500, '/api/v1/account'));
    renderAt(<Profile />, '/profile');
    await waitFor(() => expect(screen.getByText("Couldn't load your profile")).toBeTruthy());

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Profile' })).toBeTruthy());
    expect(load).toHaveBeenCalledTimes(2);
  });
});
