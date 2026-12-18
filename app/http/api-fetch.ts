import {
  isAuthEndpoint,
  isRefreshRefusal,
  isTransientStatus,
  MAX_RETRIES,
  RequestTimeoutError,
  retryBackoffMs,
  timeoutMsFor,
} from '../../src/app/interceptors/request-policy';
import { HttpError } from './http-error';

/** Sends a request and answers with its response: `fetch`, and each layer over it. */
export type Send = (request: Request) => Promise<Response>;

/** What the layers need from the session (React's `session-store.ts`, Angular's `AuthService`). */
export interface RequestSession {
  /** The access token, or null for a visitor who is not signed in. */
  token(): string | null;
  /** One shared refresh; rejects with the refresh's own `HttpError` when it fails. */
  refresh(): Promise<{ token: string }>;
  /** The session ran out underneath the page: sign out and send the visitor to the form. */
  endExpiredSession(): void;
}

export interface ApiFetchOptions {
  session: RequestSession;
  /** The network; the browser's `fetch` unless a spec stands in for it. */
  fetch?: Send;
  /** Waits between attempts; a spec's fake clock stands in for it. */
  pause?: (ms: number) => Promise<void>;
}

/**
 * The `fetch` React's typed client sends every call to the BFF through (`api.ts`): Angular's three
 * interceptors as layers over the network, with their rules from `request-policy.ts`.
 *
 *   retry → auth → deadline → network
 *
 * Angular's order is retry → timeout → auth, and its timeout (`timeout({ each })`) restarts on
 * every request the auth interceptor sends, the replay after a refresh included. A layer here
 * cannot see inside the one below it, so the deadline sits under auth and runs once per request
 * sent, which is the same rule. The refresh is a call of its own through the whole stack, as
 * Angular's is.
 */
export function createApiFetch({
  session,
  fetch = (request) => globalThis.fetch(request),
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: ApiFetchOptions): Send {
  return withRetry(withAuth(withDeadline(withStatusZero(fetch)), session), pause);
}

/**
 * A couple of quick retries over a blip (`isTransientStatus`), after 250 ms and then 500 ms. A
 * failure is either an answer (a `Response` with its status) or a thrown `HttpError` (no answer at
 * all, or a refresh that failed); both are retried by the same rule. A deadline that passed is
 * not: it has no status.
 */
export function withRetry(send: Send, pause: (ms: number) => Promise<void>): Send {
  return async (request) => {
    for (let attempt = 0; ; attempt++) {
      const retryable = (status: number) =>
        attempt < MAX_RETRIES && isTransientStatus(status, request.method);
      try {
        // Each attempt sends a copy: a request's body can be read only once.
        const response = await send(request.clone());
        if (!retryable(response.status)) {
          return response;
        }
      } catch (error) {
        if (!(error instanceof HttpError) || !retryable(error.status)) {
          throw error;
        }
      }
      await pause(retryBackoffMs(attempt + 1));
    }
  };
}

/**
 * The bearer token on an API call, credentials on an auth call (`isAuthEndpoint`), and on a 401
 * one shared refresh that replays the call with the new token. Only the refresh's own 401 or 403
 * ends the session (`isRefreshRefusal`); any other failure of the refresh fails the call with the
 * refresh's error, so the page says "can't reach the server" rather than "sign in", and the next
 * call tries again.
 */
export function withAuth(send: Send, session: RequestSession): Send {
  return async (request) => {
    const authEndpoint = isAuthEndpoint(request.url);
    const token = session.token();
    const response = await send(withSession(request.clone(), token, authEndpoint));

    // A visitor who is not signed in has no session to end, and ending one sends them to the
    // form: a public page whose data needs auth says so itself. Whether a refresh cookie could
    // have signed them in was asked once, as the page loaded (the session store's restore).
    if (response.status !== 401 || authEndpoint || !token) {
      return response;
    }

    let refreshed: { token: string };
    try {
      refreshed = await session.refresh();
    } catch (refreshError) {
      if (refreshError instanceof HttpError && isRefreshRefusal(refreshError.status)) {
        session.endExpiredSession();
      }
      throw refreshError;
    }
    // The replay's own answer (a Premium 403, a 500) belongs to that call, not to the session.
    return send(withBearer(request, refreshed.token));
  };
}

function withSession(request: Request, token: string | null, authEndpoint: boolean): Request {
  if (authEndpoint) {
    return new Request(request, { credentials: 'include' });
  }
  return token ? withBearer(request, token) : request;
}

function withBearer(request: Request, token: string): Request {
  const headers = new Headers(request.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return new Request(request, { headers });
}

/**
 * Fails a request the server accepted and never answered (`timeoutMsFor`), with the same
 * `RequestTimeoutError` Angular raises, and cancels it. The body is read inside the deadline too,
 * as Angular's HttpClient reads it before it answers.
 */
export function withDeadline(send: Send): Send {
  return async (request) => {
    const timeoutMs = timeoutMsFor(request.method);
    const controller = new AbortController();
    const fromCaller = () => controller.abort(request.signal.reason);
    if (request.signal.aborted) {
      fromCaller();
    }
    request.signal.addEventListener('abort', fromCaller);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new RequestTimeoutError(request.method, request.url, timeoutMs));
      }, timeoutMs);
    });
    const answer = (async () => {
      const response = await send(new Request(request, { signal: controller.signal }));
      // Reading a copy to the end keeps the whole body in the response handed back, under the
      // deadline, while the response keeps its URL.
      await response.clone().arrayBuffer();
      return response;
    })();
    try {
      return await Promise.race([answer, deadline]);
    } finally {
      clearTimeout(timer);
      request.signal.removeEventListener('abort', fromCaller);
      // The losing side settles unheard; its rejection is no error of anybody's.
      answer.catch(() => undefined);
    }
  };
}

/**
 * `fetch` rejects when nothing came back at all; Angular calls that status 0, and so does the
 * policy. A request cancelled on purpose (its signal aborted) is not one: that rejection passes
 * as it is.
 */
export function withStatusZero(send: Send): Send {
  return async (request) => {
    try {
      return await send(request);
    } catch (error) {
      if (request.signal.aborted) {
        throw error;
      }
      throw new HttpError(0, request.url, undefined, { cause: error });
    }
  };
}
