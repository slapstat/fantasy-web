import createClient from 'openapi-fetch';
import { environment } from '../src/environments/environment';
import type { paths } from './api/schema';
import { createFeatures } from './features/features';
import { createApiFetch } from './http/api-fetch';
import { unwrap } from './http/http-error';
import { analytics, reporter } from './reporting/reporting';
import { createSessionStore } from './session/session-store';

/**
 * The app-wide services React's pages share, one each per document: the session, the typed
 * client every call to the BFF goes through, and the runtime flags. Angular's are root services;
 * these are module singletons, read in components through `useValue`.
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
  requestLogout: () => unwrap(api.POST('/api/v1/auth/logout')),
  followers: [analytics, reporter],
  navigate: (url) => navigateTo(url),
  currentUrl: () => window.location.pathname + window.location.search + window.location.hash,
});

/** The BFF's typed client (`app/api/schema.d.ts`, generated from specs/bff-openapi.yaml). */
export const api = createClient<paths>({
  baseUrl: environment.rootUrl,
  fetch: createApiFetch({ session }),
});

export const features = createFeatures(() => unwrap(api.GET('/api/v1/features')));
