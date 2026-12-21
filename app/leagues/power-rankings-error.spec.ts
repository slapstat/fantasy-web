import { describe, expect, it } from 'vitest';
import { RequestTimeoutError } from '../../src/app/interceptors/request-policy';
import { FAILURE_ON_OUR_SIDE_MESSAGE, HttpError } from '../http/http-error';
import { powerRankingsMessage, powerRankingsRetryable } from './power-rankings-error';

// Angular's power-rankings-error.spec.ts, case for case, over React's HttpError.

const refusal = (status: number) => new HttpError(status, '/api/v1/league-summaries/yahoo/x');

describe('power rankings failures', () => {
  /**
   * The case this exists for. The endpoint was refused by the server's own configuration and the
   * page told its reader to check their connection, which sent them looking in the one place the
   * fault could not be.
   */
  it('owns a refusal the reader cannot do anything about', () => {
    expect(powerRankingsMessage(refusal(403))).toEqual(FAILURE_ON_OUR_SIDE_MESSAGE);
    expect(powerRankingsMessage(refusal(400))).toEqual(FAILURE_ON_OUR_SIDE_MESSAGE);
    expect(powerRankingsMessage(refusal(500))).toEqual(FAILURE_ON_OUR_SIDE_MESSAGE);
    expect(powerRankingsRetryable(refusal(403))).toBe(false);
  });

  it('names the move where the reader has one', () => {
    expect(powerRankingsMessage(refusal(401))).toContain('Sign in again');
    expect(powerRankingsMessage(refusal(404))).toContain('Yahoo account');
    expect(powerRankingsMessage(refusal(424))).toContain('Reconnect');
    expect(powerRankingsMessage(refusal(429))).toContain('Wait a minute');
  });

  it('blames nobody in particular when the server was never reached', () => {
    expect(powerRankingsMessage(refusal(0))).toContain("can't reach the server");
    expect(powerRankingsMessage(new RequestTimeoutError('GET', '/x', 1000))).toEqual(
      FAILURE_ON_OUR_SIDE_MESSAGE,
    );
  });

  /** A button that answers the same way every time is worse than no button. */
  it('offers another try only where one could answer differently', () => {
    expect(powerRankingsRetryable(refusal(401))).toBe(false);
    expect(powerRankingsRetryable(refusal(404))).toBe(false);
    expect(powerRankingsRetryable(refusal(424))).toBe(true);
    expect(powerRankingsRetryable(refusal(429))).toBe(true);
    expect(powerRankingsRetryable(refusal(503))).toBe(true);
    expect(powerRankingsRetryable(null)).toBe(true);
  });

  /** ESPN's refusals are about the league id and the cookies, never about a Yahoo account. */
  it("speaks of ESPN's league and cookies for an ESPN league", () => {
    expect(powerRankingsMessage(refusal(400), 'espn')).toContain('espn_s2 and SWID');
    expect(powerRankingsMessage(refusal(404), 'espn')).toContain('this season');
    expect(powerRankingsMessage(refusal(404), 'espn')).not.toContain('Yahoo');
    expect(powerRankingsMessage(refusal(400), 'yahoo')).toEqual(FAILURE_ON_OUR_SIDE_MESSAGE);
  });
});
