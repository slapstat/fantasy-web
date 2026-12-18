// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  IDEMPOTENT_METHODS,
  isTransientStatus,
  MAX_RETRIES,
  retryBackoffMs,
  TRANSIENT_STATUSES,
} from '../../src/app/interceptors/request-policy';
import { type Send, withRetry, withStatusZero } from './api-fetch';
import { HttpError } from './http-error';

/**
 * Angular's retry.interceptor.spec.ts, scenario for scenario, against React's retry layer. Where
 * Angular's asks `isTransientError` about an error, this sends a call through the layer and counts
 * what reached the network; the pure rules are the shared ones in request-policy.ts.
 */

/** A network that answers `first`, then 200; status 0 is a fetch that gets nothing back. */
function network(first: number) {
  const sent: Request[] = [];
  const send = vi.fn<Send>(async (request) => {
    sent.push(request);
    if (sent.length > 1) {
      return new Response('{}', { status: 200 });
    }
    if (first === 0) {
      throw new TypeError('Failed to fetch');
    }
    return new Response(null, { status: first });
  });
  const pauses: number[] = [];
  const pause = async (ms: number) => {
    pauses.push(ms);
  };
  return { fetch: withRetry(withStatusZero(send), pause), sent, pauses };
}

const call = (method: string) =>
  new Request('http://localhost:8080/api/v1/projections', {
    method,
    body: method === 'GET' || method === 'HEAD' ? undefined : '{}',
  });

/** What the caller ends up with: the response's status, or the status of the error thrown. */
async function outcome(fetch: Send, request: Request): Promise<number> {
  try {
    return (await fetch(request)).status;
  } catch (error) {
    return error instanceof HttpError ? error.status : -1;
  }
}

describe('the retry layer', () => {
  describe('which failures it sends again', () => {
    it.each(TRANSIENT_STATUSES)(
      'treats gateway/connection status %i as transient',
      async (status) => {
        const { fetch, sent } = network(status);

        expect(await outcome(fetch, call('GET'))).toEqual(200);
        expect(sent).toHaveLength(2);
      },
    );

    it.each([400, 401, 403, 404, 409, 500])(
      'does not treat status %i as transient',
      async (status) => {
        const { fetch, sent } = network(status);

        expect(await outcome(fetch, call('GET'))).toEqual(status);
        expect(sent).toHaveLength(1);
      },
    );

    // The network only ever fails with status 0, so the error that is no HTTP error comes from
    // above it: a refresh that broke in the client, say.
    it('does not treat a non-HTTP error as transient', async () => {
      const send = vi.fn<Send>(async () => {
        throw new Error('boom');
      });

      await expect(withRetry(send, async () => undefined)(call('GET'))).rejects.toThrow('boom');
      expect(send).toHaveBeenCalledTimes(1);
    });

    it.each(IDEMPOTENT_METHODS)('retries a dropped connection on %s', async (method) => {
      const { fetch, sent } = network(0);

      expect(await outcome(fetch, call(method))).toEqual(200);
      expect(sent).toHaveLength(2);
    });

    // A dropped POST may already have been processed server-side; replaying it could create
    // a duplicate, and it re-uploads the whole body over a link that just failed.
    it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
      'does not retry a dropped connection on %s',
      async (method) => {
        const { fetch, sent } = network(0);

        expect(await outcome(fetch, call(method))).toEqual(0);
        expect(sent).toHaveLength(1);
      },
    );

    it.each([502, 503, 504])('still retries gateway status %i on a POST', async (status) => {
      const { fetch, sent } = network(status);

      expect(await outcome(fetch, call('POST'))).toEqual(200);
      expect(sent).toHaveLength(2);
      // The replay carries the body again: each attempt sends a copy of the request.
      expect(await sent[1].text()).toEqual('{}');
    });

    // `Request` spells a standard method in capitals whatever it was given, so the rule is asked
    // directly, as Angular's spec asks it of a lower-case method.
    it('matches the method case-insensitively', () => {
      expect(isTransientStatus(0, 'get')).toEqual(true);
    });
  });

  describe('retryBackoffMs', () => {
    it('grows exponentially from 250ms', async () => {
      expect(retryBackoffMs(1)).toEqual(250);
      expect(retryBackoffMs(2)).toEqual(500);

      const send = vi.fn<Send>(async () => new Response(null, { status: 503 }));
      const pauses: number[] = [];
      const fetch = withRetry(send, async (ms) => {
        pauses.push(ms);
      });

      expect((await fetch(call('GET'))).status).toEqual(503);
      expect(pauses).toEqual([250, 500]);
      expect(send).toHaveBeenCalledTimes(MAX_RETRIES + 1);
    });

    it('caps the delay at 1s', () => {
      expect(retryBackoffMs(3)).toEqual(1000);
      expect(retryBackoffMs(MAX_RETRIES + 5)).toEqual(1000);
    });
  });

  it('keeps the total retry window short — a couple of quick attempts, not a cold-start wait', () => {
    const totalWindowMs = Array.from({ length: MAX_RETRIES }, (_, i) =>
      retryBackoffMs(i + 1),
    ).reduce((sum, ms) => sum + ms, 0);

    expect(totalWindowMs).toBeLessThanOrEqual(2000);
  });
});
