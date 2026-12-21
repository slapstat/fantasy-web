import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splits } from './whos-hot-api';

// The two measured reads behind one span, against a stand-in network: Angular's `forkJoin` lets
// go of the other request when one fails, and unsubscribing aborts it.

const SPAN = { season: 2026, lastGames: 5 };

describe("Who's Hot's measured reads", () => {
  /** The requests made, by path. */
  let requests: Map<string, Request>;
  let answer: (request: Request) => Promise<Response>;

  beforeEach(() => {
    requests = new Map();
    vi.stubGlobal('fetch', (request: Request) => {
      requests.set(new URL(request.url).pathname, request);
      return answer(request);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** An answer that never comes, given up only when the request is aborted. */
  function hanging(request: Request): Promise<Response> {
    return new Promise((_, reject) =>
      request.signal.addEventListener('abort', () => reject(request.signal.reason as Error)),
    );
  }

  it("lets go of the goalies' read once the skaters' fails", async () => {
    answer = (request) =>
      request.url.includes('/splits/skaters')
        ? Promise.resolve(new Response(null, { status: 404 }))
        : hanging(request);

    await expect(splits(SPAN)).rejects.toBeTruthy();

    expect(requests.get('/api/v1/projection-model/splits/goalies')?.signal.aborted).toBe(true);
  });

  it('aborts both when the page no longer reads the span', async () => {
    answer = hanging;
    const reader = new AbortController();

    const pending = splits(SPAN, reader.signal);
    await vi.waitFor(() => expect(requests.size).toBe(2));
    reader.abort();

    await expect(pending).rejects.toBeTruthy();
    for (const request of requests.values()) {
      expect(request.signal.aborted).toBe(true);
    }
  });

  it('asks for the span in the order the generated client writes it', async () => {
    answer = () => Promise.resolve(Response.json([]));

    await splits(SPAN);

    expect(requests.get('/api/v1/projection-model/splits/skaters')?.url).toMatch(
      /\?season=2026&lastGames=5&limit=1000$/,
    );
  });
});
