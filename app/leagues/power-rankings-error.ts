import { powerRankingsErrorRules } from '../../src/app/team-power-rankings/power-rankings-error-rules';
import { HttpError } from '../http/http-error';

/**
 * How Team Power Rankings and Draft Analysis read a failed read of a league: the rules Angular's
 * `power-rankings-error.ts` applies to its `HttpErrorResponse`, over `HttpError`
 * (`src/app/team-power-rankings/power-rankings-error-rules.ts`).
 */
export const { powerRankingsMessage, powerRankingsRetryable } = powerRankingsErrorRules((error) =>
  error instanceof HttpError ? error.status : null,
);
