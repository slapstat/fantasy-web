import { HttpErrorResponse } from '@angular/common/http';
import { httpErrorRules } from './http-error-rules';

// Defined beside the deadlines that raise it, which React's fetch layers share; re-exported so
// this file stays the import site for the app's error helpers.
export { RequestTimeoutError } from '../interceptors/request-policy';
// The rules themselves are framework-free (`http-error-rules.ts`), shared with React's pages.
export { FAILURE_ON_OUR_SIDE_MESSAGE, SERVER_UNREACHABLE_MESSAGE } from './http-error-rules';

const rules = httpErrorRules((error) => (error instanceof HttpErrorResponse ? error.status : null));

export const isConnectivityError = rules.isConnectivityError;

/**
 * Whether a failure is ours rather than the reader's connection. A dead backend often reaches the
 * browser as status 0 rather than a 503, because the proxy's error page carries no CORS headers,
 * so status 0 counts as ours unless the browser itself says it is offline.
 */
export const isFailureOnOurSide = rules.isFailureOnOurSide;

/**
 * The server holds nothing under that id for this user. A row another account owns answers the
 * same, so a 404 cannot tell deleted from someone else's, and neither should the message.
 */
export const isNotFound = rules.isNotFound;

export const messageForError = rules.messageForError;
