import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_OUT, type SessionSnapshot } from '../session/session-store';
import { createStore } from '../store';
import { type AccountResponse, createAccountStore } from './account-store';

const PROFILE: AccountResponse = { email: 'owner@example.com', username: 'alex' };
const picture = new Blob(['png'], { type: 'image/png' });
const SIGNED_IN: SessionSnapshot = { loggedIn: true, admin: false, emailVerified: true };

function setup() {
  const session = createStore<SessionSnapshot>(SIGNED_OUT);
  let objectUrls = 0;
  const deps = {
    session,
    tokenEmail: vi.fn(() => 'token@example.com'),
    getAccount: vi.fn(() => Promise.resolve(PROFILE)),
    getAvatar: vi.fn<() => Promise<Blob | null>>(() => Promise.resolve(picture)),
    putUsername: vi.fn((username: string) => Promise.resolve({ ...PROFILE, username })),
    putAvatar: vi.fn<(picture: Blob) => Promise<void>>(() => Promise.resolve()),
    deleteAvatar: vi.fn(() => Promise.resolve()),
    createObjectURL: vi.fn(() => `blob:fake/${++objectUrls}`),
    revokeObjectURL: vi.fn(),
  };
  return { session, deps, account: createAccountStore(deps) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createAccountStore', () => {
  let store: ReturnType<typeof setup>;

  beforeEach(() => {
    store = setup();
  });

  it('shows the email from the token until the profile has loaded', () => {
    expect(store.account.email()).toEqual('token@example.com');
  });

  it('loads the profile and the picture as soon as a session starts', async () => {
    const { account, session, deps } = store;
    account.follow();
    expect(deps.getAccount).not.toHaveBeenCalled();

    session.set(SIGNED_IN);
    await settle();

    expect(account.snapshot.get().username).toEqual('alex');
    expect(account.email()).toEqual('owner@example.com');
    expect(account.snapshot.get().avatarUrl).toEqual('blob:fake/1');
  });

  it('loads them at once when it starts following a session already under way', async () => {
    const { account, session, deps } = store;
    session.set(SIGNED_IN);

    account.follow();
    account.follow();
    await settle();

    expect(deps.getAccount).toHaveBeenCalledTimes(1);
    expect(deps.getAvatar).toHaveBeenCalledTimes(1);
    expect(account.snapshot.get().username).toEqual('alex');
  });

  it('reads an empty answer as no picture', async () => {
    const { account, deps } = store;
    deps.getAvatar.mockResolvedValue(null);

    await account.loadAvatar();

    expect(account.snapshot.get().avatarUrl).toBeNull();
    expect(deps.createObjectURL).not.toHaveBeenCalled();
  });

  it('lets go of the previous picture when a new one replaces it', async () => {
    const { account, deps } = store;

    await account.loadAvatar();
    await account.loadAvatar();

    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:fake/1');
    expect(account.snapshot.get().avatarUrl).toEqual('blob:fake/2');
  });

  it('saves the name, and remembers the profile the BFF answers with', async () => {
    const { account, deps } = store;

    const saved = await account.setUsername('beerleaguehero');

    expect(deps.putUsername).toHaveBeenCalledWith('beerleaguehero');
    expect(saved.username).toEqual('beerleaguehero');
    expect(account.snapshot.get().username).toEqual('beerleaguehero');
  });

  it('uploads the picture and shows it straight away', async () => {
    const { account, deps } = store;

    await account.setAvatar(picture);

    expect(deps.putAvatar).toHaveBeenCalledWith(picture);
    expect(deps.createObjectURL).toHaveBeenCalledWith(picture);
    expect(account.snapshot.get().avatarUrl).toEqual('blob:fake/1');
  });

  it('removes the picture', async () => {
    const { account, deps } = store;
    await account.setAvatar(picture);

    await account.removeAvatar();

    expect(deps.deleteAvatar).toHaveBeenCalled();
    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:fake/1');
    expect(account.snapshot.get().avatarUrl).toBeNull();
  });

  it('keeps the picture shown when the upload fails', async () => {
    const { account, deps } = store;
    await account.loadAvatar();
    deps.putAvatar.mockRejectedValue(new Error('down'));

    await expect(account.setAvatar(picture)).rejects.toThrow('down');

    expect(account.snapshot.get().avatarUrl).toEqual('blob:fake/1');
  });

  // The header falls back to an initial and the page reports its own outage.
  it('says nothing of a profile or a picture that would not load', async () => {
    const { account, session, deps } = store;
    deps.getAccount.mockRejectedValue(new Error('down'));
    deps.getAvatar.mockRejectedValue(new Error('down'));
    account.follow();

    session.set(SIGNED_IN);
    await settle();

    expect(account.snapshot.get()).toEqual({ account: null, username: null, avatarUrl: null });
  });

  /**
   * The next person to sign in on this browser must not see the last one's name or face, even
   * for the moment before their own profile arrives.
   */
  it('drops the profile and the picture when the session ends', async () => {
    const { account, session, deps } = store;
    account.follow();
    session.set(SIGNED_IN);
    await settle();

    session.set(SIGNED_OUT);

    expect(account.snapshot.get().username).toBeNull();
    expect(account.email()).toEqual('token@example.com');
    expect(account.snapshot.get().avatarUrl).toBeNull();
    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:fake/1');
  });
});
