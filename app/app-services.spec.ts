import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { avatarForm, connectNavigation, session, signOutEverywhere } from './app-services';

// How the shared stores talk to the BFF where Angular's generated client and services did:
// AccountService's upload and AuthService's sign-out everywhere, against a stand-in network.

/** A token the session takes for a signed-in one: a JWT whose payload names a subject. */
const TOKEN = `x.${btoa(JSON.stringify({ sub: 'user-1', exp: 4102444800 }))}.x`;

describe('the app services', () => {
  let requests: Request[];
  let answer: (request: Request) => Response;
  const navigate = vi.fn<(url: string) => void>();

  beforeEach(() => {
    requests = [];
    answer = () => new Response(null, { status: 204 });
    vi.stubGlobal('fetch', (request: Request) => {
      requests.push(request);
      return Promise.resolve(answer(request));
    });
    navigate.mockReset();
    connectNavigation(navigate);
    session.storeTokens({ token: TOKEN } as never, { thenNavigate: false });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
  });

  // The request itself is built by Node's fetch, which cannot read jsdom's form: its body, then.
  it('uploads a picture as a form with the picture as its file', async () => {
    const picture = new Blob(['jpeg'], { type: 'image/jpeg' });

    const form = avatarForm(picture);

    expect([...form.keys()]).toEqual(['file']);
    const file = form.get('file') as File;
    expect(file.type).toBe('image/jpeg');
    expect(await file.text()).toBe('jpeg');
  });

  it('revokes every session before signing out here', async () => {
    await signOutEverywhere();

    const paths = requests.map((request) => new URL(request.url).pathname);
    expect(paths[0]).toBe('/api/v1/account/sessions/revoke');
    expect(session.token()).toBeNull();
  });

  it('keeps this session when the revoke fails, for the page to report', async () => {
    answer = () => new Response(null, { status: 500 });

    await expect(signOutEverywhere()).rejects.toBeTruthy();

    expect(session.token()).toBe(TOKEN);
    expect(navigate).not.toHaveBeenCalled();
  });
});
