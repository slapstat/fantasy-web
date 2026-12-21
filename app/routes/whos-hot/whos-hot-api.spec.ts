import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerSplitResponse } from '../../../src/app/api/models/player-split-response';
import { splits, splitSeasons } from './whos-hot-api';

// Angular's whos-hot.service.spec.ts, its requests case for case, against a stand-in network:
// what each span asks of the server, and that the two halves are let go of together. The shaping
// of a split into a board row is the framework-free `whos-hot-splits.ts`, which Angular's spec
// still holds through the service.

const SPAN = { season: 2025, fromGame: 63, toGame: 82 };

function split(overrides: Partial<PlayerSplitResponse> = {}): PlayerSplitResponse {
  return {
    playerId: 5000,
    name: 'Connor McDavid',
    teamAbbrev: 'EDM',
    type: 'skater',
    games: 20,
    firstTeamGame: 63,
    lastTeamGame: 82,
    stats: { goals: 13, assists: 20, points: 33, hits: 18, blocks: 9 },
    ...overrides,
  };
}

describe("Who's Hot's reads", () => {
  /** The requests made, by path. */
  let requests: Map<string, Request>;
  let answer: (request: Request) => Promise<Response>;

  beforeEach(() => {
    requests = new Map();
    answer = () => Promise.resolve(Response.json([]));
    vi.stubGlobal('fetch', (request: Request) => {
      requests.set(new URL(request.url).pathname, request);
      return answer(request);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** What the half was asked, as its query. */
  function asked(half: 'skaters' | 'goalies'): URLSearchParams {
    const request = requests.get(`/api/v1/projection-model/splits/${half}`);
    if (!request) {
      throw new Error(`no ${half} request`);
    }
    return new URL(request.url).searchParams;
  }

  /** An answer that never comes, given up only when the request is aborted. */
  function hanging(request: Request): Promise<Response> {
    return new Promise((_, reject) =>
      request.signal.addEventListener('abort', () => reject(request.signal.reason as Error)),
    );
  }

  it('asks for both bounds of the span, for skaters and goalies alike', async () => {
    expect(await splits({ season: 2025, fromGame: 50, toGame: 82 })).toEqual([]);

    for (const half of ['skaters', 'goalies'] as const) {
      expect(asked(half).get('season')).toEqual('2025');
      expect(asked(half).get('fromGame')).toEqual('50');
      expect(asked(half).get('toGame')).toEqual('82');
    }
  });

  it('asks for the last N as a count, so mid-season the server counts each team back itself', async () => {
    expect(await splits({ season: 2026, lastGames: 5 })).toEqual([]);

    for (const half of ['skaters', 'goalies'] as const) {
      expect(asked(half).get('season')).toEqual('2026');
      expect(asked(half).get('lastGames')).toEqual('5');
      expect(asked(half).has('fromGame')).toEqual(false);
      expect(asked(half).has('toGame')).toEqual(false);
    }
  });

  it('asks in the order the generated client writes the query', async () => {
    await splits({ season: 2026, lastGames: 5 });

    expect(requests.get('/api/v1/projection-model/splits/skaters')?.url).toMatch(
      /\?season=2026&lastGames=5&limit=1000$/,
    );
  });

  it('reads each season with its own length from the server', async () => {
    answer = () =>
      Promise.resolve(
        Response.json({
          defaultSeason: 2025,
          seasons: [
            { season: 2026, scheduleGames: 84, gamesPlayed: 0 },
            { season: 2025, scheduleGames: 82, gamesPlayed: 82 },
          ],
        }),
      );

    const seasons = await splitSeasons();

    expect(requests.has('/api/v1/projection-model/splits/seasons')).toBe(true);
    expect(seasons.defaultSeason).toEqual(2025);
    expect(seasons.seasons.map((season) => season.scheduleGames)).toEqual([84, 82]);
  });

  it('drops both requests when the page no longer reads the span', async () => {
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

  // Angular's `forkJoin` lets go of the other half when one fails, and unsubscribing aborts it.
  it("lets go of the goalies' read once the skaters' fails", async () => {
    answer = (request) =>
      request.url.includes('/splits/skaters')
        ? Promise.resolve(new Response(null, { status: 404 }))
        : hanging(request);

    await expect(splits(SPAN)).rejects.toBeTruthy();

    expect(requests.get('/api/v1/projection-model/splits/goalies')?.signal.aborted).toBe(true);
  });

  it('returns skaters and goalies together, skaters first', async () => {
    answer = (request) =>
      Promise.resolve(
        Response.json(
          request.url.includes('/splits/skaters')
            ? [split()]
            : [split({ playerId: 6000, name: 'Stuart Skinner', type: 'goalie', stats: { w: 12 } })],
        ),
      );

    const hot = await splits(SPAN);

    expect(hot.map((player) => player.projection.type)).toEqual(['skater', 'goalie']);
    expect(hot.map((player) => player.name)).toEqual(['Connor McDavid', 'Stuart Skinner']);
  });
});
