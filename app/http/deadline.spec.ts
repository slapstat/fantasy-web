// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  READ_TIMEOUT_MS,
  RequestTimeoutError,
  timeoutMsFor,
  WRITE_TIMEOUT_MS,
} from '../../src/app/interceptors/request-policy';
import { type Send, withDeadline, withRetry, withStatusZero } from './api-fetch';

/**
 * Angular's timeout.interceptor.spec.ts, scenario for scenario, against React's deadline layer,
 * under the retry layer as Angular's runs under its retry interceptor.
 */
describe('the deadline layer', () => {
  /** The requests that reached the network, each waiting for `answer` or its signal. */
  let pending: { request: Request; answer: (response: Response) => void }[];
  let fetch: Send;

  beforeEach(() => {
    vi.useFakeTimers();
    pending = [];
    const network: Send = (request) =>
      new Promise<Response>((resolve, reject) => {
        pending.push({ request, answer: resolve });
        request.signal.addEventListener('abort', () => reject(request.signal.reason as Error));
      });
    fetch = withRetry(
      withDeadline(withStatusZero(network)),
      (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const read = () => new Request('http://localhost:8080/api/v1/projections');
  const write = () =>
    new Request('http://localhost:8080/api/v1/projections/1', { method: 'PUT', body: '{}' });

  /** Starts a call, and keeps whatever it ends in. */
  function start(request: Request) {
    const result: { response?: Response; error?: unknown } = {};
    void fetch(request).then(
      (response) => (result.response = response),
      (error: unknown) => (result.error = error),
    );
    return result;
  }

  it('fails a read the server never answers, once the read timeout has passed', async () => {
    const result = start(read());
    await vi.advanceTimersByTimeAsync(0);
    const [{ request }] = pending;

    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS - 1);
    expect(result.error).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    expect(result.error).toBeInstanceOf(RequestTimeoutError);
    expect(request.signal.aborted).toBe(true);
  });

  it('does not retry a timed-out request', async () => {
    start(read());

    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS + 5_000);

    expect(pending).toHaveLength(1);
  });

  it('lets an answer that arrives before the timeout through', async () => {
    const result = start(read());
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS - 1);

    pending[0].answer(new Response('[]', { status: 200 }));
    await vi.advanceTimersByTimeAsync(0);

    expect(await result.response?.json()).toEqual([]);
  });

  it('gives a write the longer timeout', async () => {
    const result = start(write());

    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    expect(result.error).toBeUndefined();

    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS - READ_TIMEOUT_MS);
    expect(result.error).toBeInstanceOf(RequestTimeoutError);
  });

  it.each(['GET', 'HEAD', 'OPTIONS', 'get'])('gives %s the read timeout', (method) => {
    expect(timeoutMsFor(method)).toEqual(READ_TIMEOUT_MS);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('gives %s the write timeout', (method) => {
    expect(timeoutMsFor(method)).toEqual(WRITE_TIMEOUT_MS);
  });

  it('is not a transient error to the retry layer', async () => {
    const timedOut = vi.fn<Send>(async (request) => {
      throw new RequestTimeoutError(request.method, request.url, READ_TIMEOUT_MS);
    });

    await expect(withRetry(timedOut, async () => undefined)(read())).rejects.toBeInstanceOf(
      RequestTimeoutError,
    );
    expect(timedOut).toHaveBeenCalledTimes(1);
  });

  // Not in Angular's spec, which never sees a body: the body is part of the answer, and a server
  // that sends the headers and then stalls has not answered either.
  it('fails a read whose body never finishes arriving', async () => {
    const result = start(read());
    await vi.advanceTimersByTimeAsync(0);
    const stalled = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('[{"id":'));
      },
    });
    pending[0].answer(new Response(stalled, { status: 200 }));

    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);

    expect(result.error).toBeInstanceOf(RequestTimeoutError);
  });

  it('lets a caller that gives up cancel the request, without calling it a timeout', async () => {
    const caller = new AbortController();
    const result = start(new Request(read(), { signal: caller.signal }));
    await vi.advanceTimersByTimeAsync(0);

    caller.abort();
    await vi.advanceTimersByTimeAsync(0);

    expect(pending[0].request.signal.aborted).toBe(true);
    expect(result.error).not.toBeInstanceOf(RequestTimeoutError);
    expect(pending).toHaveLength(1);
  });
});
