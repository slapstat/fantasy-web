import { HttpErrorResponse } from '@angular/common/http';
import { powerRankingsErrorRules } from './power-rankings-error-rules';

// The rules themselves are framework-free (`power-rankings-error-rules.ts`), shared with React's
// pages; this file reads them over Angular's `HttpErrorResponse`.
const rules = powerRankingsErrorRules((error) =>
  error instanceof HttpErrorResponse ? error.status : null,
);

/** What a failed read of a league says to the reader: see `power-rankings-error-rules.ts`. */
export const powerRankingsMessage = rules.powerRankingsMessage;

/** Whether pressing the button again could plausibly answer differently. */
export const powerRankingsRetryable = rules.powerRankingsRetryable;
