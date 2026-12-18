import createClient from 'openapi-fetch';
import { isReactRoute } from '../src/app/shared/route-owners';
import { environment } from '../src/environments/environment';
import { createAccountStore } from './account/account-store';
import { createEntitlementStore } from './account/entitlement-store';
import type { paths } from './api/schema';
import { createFeatures } from './features/features';
import { acceptLikeAngular } from './http/accept';
import { createApiFetch } from './http/api-fetch';
import { unwrap } from './http/http-error';
import { analytics, reporter } from './reporting/reporting';
import { createSessionStore } from './session/session-store';

/**
 * The app-wide services React's pages share, one each per document: the session, the typed
 * client every call to the BFF goes through, the runtime flags, and the account and its plan.
 * Angular's are root services; these are module singletons, read in components through
 * `useValue`.
 */

/** The browser's storage, or null where it refuses access (some private modes, blocked cookies). */
function storage(kind: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

/** How the session moves the visitor; the root route hands it React Router's once it is up. */
let navigateTo: (url: string) => void = (url) => window.location.assign(url);

export function connectNavigation(navigate: (url: string) => void): void {
  navigateTo = navigate;
}

export const session = createSessionStore({
  local: storage('localStorage'),
  tab: storage('sessionStorage'),
  requestRefresh: (legacyRefreshToken) =>
    unwrap(
      api.POST('/api/v1/auth/refresh', {
        body: legacyRefreshToken ? { refreshToken: legacyRefreshToken } : undefined,
      }),
    ),
  // `keepalive`: the answer clears the refresh cookie, and a page load must not cancel it.
  requestLogout: () => unwrap(api.POST('/api/v1/auth/logout', { keepalive: true })),
  followers: [analytics, reporter],
  navigate: (url) => navigateTo(url),
  loadsPage: (url) => !isReactRoute(new URL(url, window.location.origin).pathname),
  currentUrl: () => window.location.pathname + window.location.search + window.location.hash,
});

/** The BFF's typed client (`app/api/schema.d.ts`, generated from specs/bff-openapi.yaml). */
export const api = createClient<paths>({
  baseUrl: environment.rootUrl,
  fetch: createApiFetch({ session }),
});
api.use(acceptLikeAngular);

export const features = createFeatures(() => unwrap(api.GET('/api/v1/features')));

/** The signed-in account's profile and picture, following the session (`AccountService`). */
export const account = createAccountStore({
  session: session.snapshot,
  tokenEmail: () => session.email(),
  getAccount: () => unwrap(api.GET('/api/v1/account')),
  // An account without a picture gets an empty 204, which comes back as no data at all.
  getAvatar: async () => {
    // The Accept header Angular's generated client sends for it.
    const picture: unknown = await unwrap(
      api.GET('/api/v1/account/avatar', { parseAs: 'blob', headers: { Accept: 'image/*' } }),
    );
    return picture instanceof Blob ? picture : null;
  },
  putUsername: (username) => unwrap(api.PUT('/api/v1/account/username', { body: { username } })),
  // A form with the picture as its `file`, as Angular's generated client sends it (no file name,
  // so the browser calls it "blob"), and the Accept header and empty answer it expects.
  putAvatar: async (picture) => {
    await unwrap(
      api.PUT('/api/v1/account/avatar', {
        body: { file: picture as unknown as string },
        bodySerializer: (body) => avatarForm(body?.file as unknown as Blob),
        headers: { Accept: '*/*' },
        parseAs: 'text',
      }),
    );
  },
  deleteAvatar: async () => {
    await unwrap(
      api.DELETE('/api/v1/account/avatar', { headers: { Accept: '*/*' }, parseAs: 'text' }),
    );
  },
  createObjectURL: (picture) => URL.createObjectURL(picture),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
});

/** The picture's upload: a form with the picture as its `file`, as Angular's client builds it. */
export function avatarForm(picture: Blob): FormData {
  const form = new FormData();
  form.append('file', picture);
  return form;
}

/** The account's plan, read live and following the session (`EntitlementService`). */
export const entitlements = createEntitlementStore({
  session: session.snapshot,
  getEntitlements: () => unwrap(api.GET('/api/v1/billing/entitlements')),
});

/**
 * Revokes every session the account holds, this one included, then signs out here
 * (`AuthService.signOutEverywhere`). When the request fails nothing was revoked, so this session
 * is left alone for the caller to report.
 */
export async function signOutEverywhere(): Promise<void> {
  await unwrap(
    api.POST('/api/v1/account/sessions/revoke', { headers: { Accept: '*/*' }, parseAs: 'text' }),
  );
  session.logout();
}
