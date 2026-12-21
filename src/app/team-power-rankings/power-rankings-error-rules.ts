import {
  FAILURE_ON_OUR_SIDE_MESSAGE,
  SERVER_UNREACHABLE_MESSAGE,
} from '../shared/http-error-rules';
import { Platform } from '../shared/platform-tabs/platform';

/** How Team Power Rankings and Draft Analysis read a failed read of a league. */
export interface PowerRankingsErrorRules {
  readonly powerRankingsMessage: (error: unknown, platform?: Platform | 'none') => string;
  readonly powerRankingsRetryable: (error: unknown) => boolean;
}

/**
 * The rules, over a client's own error type: Angular's `HttpErrorResponse`
 * (`power-rankings-error.ts`) and React's `HttpError` each say what status a failure carries, or
 * null for anything that is not a failed call, as `http-error-rules.ts` reads them.
 */
export function powerRankingsErrorRules(
  statusOf: (error: unknown) => number | null,
): PowerRankingsErrorRules {
  return {
    /**
     * What a failed read of a league says to the reader.
     *
     * <p>Written as a map rather than a default, because the default was wrong in the one case that
     * happened: the endpoint was refused by the server's own configuration and the page told its
     * reader to check their connection. A refusal we caused is ours to own, and an answer the reader
     * can do something about has to say what.
     */
    powerRankingsMessage: (error: unknown, platform: Platform | 'none' = 'yahoo'): string => {
      const status = statusOf(error);
      if (status === null) {
        // A request that got no answer at all: the timeout interceptor's, and ours.
        return FAILURE_ON_OUR_SIDE_MESSAGE;
      }
      switch (status) {
        case 0:
          // The browser could not reach us. Which of us is offline is not knowable from here, and
          // the error state says so in the reader's own terms when the browser knows it is online.
          return SERVER_UNREACHABLE_MESSAGE;
        case 401:
          return 'Your session has ended. Sign in again to read this league.';
        case 400:
          // Only ESPN answers 400 for a league: its refusal of a private league's cookies. A Yahoo
          // league's 400 is a request we built wrong, which is ours.
          return platform === 'espn'
            ? 'ESPN refused this league. Check your espn_s2 and SWID cookies and try again.'
            : FAILURE_ON_OUR_SIDE_MESSAGE;
        case 404:
          // ESPN's settings fall back to last season but its rosters do not, so a league the card
          // accepted can still have no teams this season.
          return platform === 'espn'
            ? 'ESPN has no league with that ID this season.'
            : "This league can't be read here. Check that your Yahoo account is still connected.";
        case 424:
          return 'Yahoo refused access to this league. Reconnect your Yahoo account and try again.';
        case 429:
          return "That's a lot of reading at once. Wait a minute and try again.";
        default:
          // Every other refusal is a fault on our side, including the 403 that started this: the
          // reader's connection has nothing to do with it, and neither has their account.
          return FAILURE_ON_OUR_SIDE_MESSAGE;
      }
    },

    /**
     * Whether pressing the button again could plausibly answer differently. A refusal that will be
     * repeated word for word gets no button — the reader's next move is elsewhere.
     */
    powerRankingsRetryable: (error: unknown): boolean => {
      const status = statusOf(error);
      if (status === null) {
        return true;
      }
      return status !== 401 && status !== 403 && status !== 404;
    },
  };
}
