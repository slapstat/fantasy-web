import { yahooRefusalOf } from '../../src/app/shared/yahoo-refusal';
import { HttpError } from './http-error';

/**
 * Yahoo's own sentence when Yahoo itself refused the call (the BFF's 424 `YAHOO_ACCESS_DENIED`),
 * an empty string for a refusal that carried none, or null for any other failure: Angular's
 * `yahooRefusalMessage` (`shared/yahoo-refused.ts`), whose comment says why it matters.
 */
export function yahooRefusalMessage(error: unknown): string | null {
  return error instanceof HttpError ? yahooRefusalOf(error.status, error.body) : null;
}
