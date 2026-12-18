import { httpErrorRules } from '../../src/app/shared/http-error-rules';

/**
 * A call to the BFF that failed: the status it answered with, or 0 when nothing came back at all
 * (a dropped connection, a refused CORS preflight, an edge 429 without CORS headers). React's
 * counterpart of Angular's `HttpErrorResponse`, so the same rules (`request-policy.ts`) read it.
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    /** The error body the BFF sent, parsed, when there was one. */
    readonly body?: unknown,
    options?: { cause?: unknown },
  ) {
    super(status === 0 ? `${url} got no response` : `${url} answered ${status}`, options);
    this.name = 'HttpError';
  }
}

/** What an openapi-fetch call resolves to, as far as `unwrap` reads it. */
interface CallResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/**
 * The data of a call that answered 2xx, or an `HttpError` for one that answered anything else:
 * openapi-fetch resolves both, and a query or a mutation needs the second to fail.
 */
export async function unwrap<T>(call: Promise<CallResult<T>>): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) {
    throw new HttpError(response.status, response.url, error);
  }
  return data as T;
}

const rules = httpErrorRules((error) => (error instanceof HttpError ? error.status : null));

/**
 * How a page reads a failed call: the rules Angular's `shared/http-error.ts` applies to its
 * `HttpErrorResponse`, over `HttpError` (`src/app/shared/http-error-rules.ts`).
 */
export const { isConnectivityError, isFailureOnOurSide, isNotFound, messageForError } = rules;

export {
  FAILURE_ON_OUR_SIDE_MESSAGE,
  SERVER_UNREACHABLE_MESSAGE,
} from '../../src/app/shared/http-error-rules';
