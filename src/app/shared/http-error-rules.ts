import { RequestTimeoutError } from '../interceptors/request-policy';

export const SERVER_UNREACHABLE_MESSAGE =
  "We can't reach the server right now. Please try again in a moment.";

export const FAILURE_ON_OUR_SIDE_MESSAGE =
  "We're having technical problems. Try again in a few minutes.";

/** How the app reads a failed call, whichever HTTP client made it. */
export interface HttpErrorRules {
  readonly isConnectivityError: (error: unknown) => boolean;
  /**
   * Whether a failure is ours rather than the reader's connection. A dead backend often reaches
   * the browser as status 0 rather than a 503, because the proxy's error page carries no CORS
   * headers, so status 0 counts as ours unless the browser itself says it is offline.
   */
  readonly isFailureOnOurSide: (error: unknown, online?: boolean) => boolean;
  /**
   * The server holds nothing under that id for this user. A row another account owns answers the
   * same, so a 404 cannot tell deleted from someone else's, and neither should the message.
   */
  readonly isNotFound: (error: unknown) => boolean;
  readonly messageForError: (error: unknown, causeMessage: string) => string;
}

/**
 * The rules, over a client's own error type: Angular's `HttpErrorResponse` (`http-error.ts`) and
 * React's `HttpError` (`app/http/http-error.ts`) each say what status a failure carries, or null
 * for anything that is not a failed call.
 */
export function httpErrorRules(statusOf: (error: unknown) => number | null): HttpErrorRules {
  const isConnectivityError = (error: unknown): boolean => {
    if (error instanceof RequestTimeoutError) {
      return true;
    }
    const status = statusOf(error);
    return status !== null && (status === 0 || status >= 500);
  };
  return {
    isConnectivityError,
    isFailureOnOurSide: (error: unknown, online = navigator.onLine): boolean => {
      if (error instanceof RequestTimeoutError) {
        return true;
      }
      const status = statusOf(error);
      if (status === null) {
        return false;
      }
      return status >= 500 || (status === 0 && online);
    },
    isNotFound: (error: unknown) => statusOf(error) === 404,
    messageForError: (error: unknown, causeMessage: string) =>
      isConnectivityError(error) ? SERVER_UNREACHABLE_MESSAGE : causeMessage,
  };
}
