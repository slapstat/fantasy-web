/**
 * Which call to the BFF is sent twice, how long one is waited on, and which carries the session:
 * the rules behind Angular's three interceptors, kept free of any framework so React's fetch
 * layers (`app/http/api-fetch.ts`) import the same ones. While both apps serve pages, a rule
 * changed here changes for both; a rule written twice would drift.
 */

export const TRANSIENT_STATUSES = [0, 502, 503, 504];
// Status 0 is a connection-level failure: the request never completed. That is NOT the same
// as "it never arrived" — the server may have processed it and only the response was lost.
// Replaying a POST/PUT/DELETE on that basis risks duplicating work, and for a large body it
// re-uploads everything over the link that just failed. So status 0 is retried only for
// methods that are safe to repeat; the gateway statuses are real answers and stay retryable
// for every method.
export const IDEMPOTENT_METHODS = ['GET', 'HEAD', 'OPTIONS'];
// A couple of quick retries smooth over a momentary gateway/connection blip (a brief
// reverse-proxy reload, a dropped keep-alive) so a single hiccup doesn't surface as an
// error. This is a small safety net, not a cold-start workaround: it deliberately does
// NOT try to ride out a full service restart — that is the job of zero-downtime deploys.
export const MAX_RETRIES = 2;
const MAX_DELAY_MS = 1000;

/** Whether an answer with this status (0 for no answer at all) is worth sending again. */
export function isTransientStatus(status: number, method: string): boolean {
  if (!TRANSIENT_STATUSES.includes(status)) {
    return false;
  }
  return status !== 0 || IDEMPOTENT_METHODS.includes(method.toUpperCase());
}

export function retryBackoffMs(retryCount: number): number {
  return Math.min(MAX_DELAY_MS, 250 * 2 ** (retryCount - 1));
}

// A server that accepts the connection and never answers raises no error at all, so without a
// bound a page waiting on it shows its loading state for as long as the tab stays open. Staging's
// BFF did exactly that for minutes on 2026-09-11.
//
// A read gets a little more than the BFF's own longest wait on a downstream service (15 s), so a
// slow answer still lands. A write gets longer, because giving up on it does not undo it: the
// server may still commit after the page has said it failed.
//
// A timeout is not retried (it has no status): a server that said nothing for this long is not
// going to answer the next attempt a second later.
export const READ_TIMEOUT_MS = 20_000;
export const WRITE_TIMEOUT_MS = 60_000;

export function timeoutMsFor(method: string): number {
  return IDEMPOTENT_METHODS.includes(method.toUpperCase()) ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS;
}

/** A request the server accepted and never answered; see `timeoutMsFor`. */
export class RequestTimeoutError extends Error {
  constructor(
    readonly method: string,
    readonly url: string,
    readonly timeoutMs: number,
  ) {
    super(`${method} ${url} got no response within ${timeoutMs} ms`);
    this.name = 'RequestTimeoutError';
  }
}

/**
 * The calls that carry the refresh cookie rather than the bearer token. The refresh token is an
 * HttpOnly cookie the BFF sets on its auth responses, and the API is on another origin, so without
 * credentials the browser neither keeps that cookie nor sends it back. No other call needs it,
 * and the cookie's path keeps it to the auth endpoints anyway.
 */
export function isAuthEndpoint(url: string): boolean {
  return url.includes('/api/v1/auth/');
}

/**
 * Only the refresh endpoint's own refusal proves the refresh token is dead. A dropped connection
 * (status 0, which is also what an edge 429 without CORS headers looks like), a 5xx or a gateway
 * error says nothing about the token, and ending the session for one deleted a refresh token that
 * was good for weeks — the next page load then had nothing to recover with.
 */
export function isRefreshRefusal(status: number): boolean {
  return status === 401 || status === 403;
}
