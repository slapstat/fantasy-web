import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectionResponse } from '../../src/app/api/models/projection-response';
import { HttpError } from '../http/http-error';

const mocks = vi.hoisted(() => ({
  loadProjection: vi.fn<(id: string) => Promise<ProjectionResponse>>(),
}));

vi.mock('./projection-api', async (original) => ({
  ...(await original<typeof import('./projection-api')>()),
  loadProjection: (id: string) => mocks.loadProjection(id),
}));

const { BoardCache } = await import('./board-cache');

describe('BoardCache', () => {
  const board = (id: string): ProjectionResponse => ({
    id,
    kind: 'projection',
    name: `Board ${id}`,
    season: '20262027',
    autoNamed: false,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    data: { settings: {} as never, players: [] },
  });

  beforeEach(() => {
    mocks.loadProjection.mockReset();
    mocks.loadProjection.mockImplementation((id) => Promise.resolve(board(id)));
  });

  it('downloads a board once, however often it is asked for', async () => {
    const cache = new BoardCache();

    expect((await cache.load('b1')).id).toEqual('b1');
    expect((await cache.load('b1')).id).toEqual('b1');

    expect(mocks.loadProjection).toHaveBeenCalledTimes(1);
  });

  /** The page's read and its preview's start together when a board is picked. */
  it('shares a request still on its way with whoever asks next', async () => {
    const cache = new BoardCache();

    const [first, second] = await Promise.all([cache.load('b1'), cache.load('b1')]);

    expect(first).toBe(second);
    expect(mocks.loadProjection).toHaveBeenCalledTimes(1);
  });

  it('keeps each board apart', async () => {
    const cache = new BoardCache();

    await cache.load('b1');
    await cache.load('b2');

    expect(mocks.loadProjection.mock.calls).toEqual([['b1'], ['b2']]);
  });

  it('asks again after a failure rather than handing on the error', async () => {
    mocks.loadProjection.mockRejectedValueOnce(new HttpError(502, '/api/v1/projections/b1'));
    const cache = new BoardCache();

    await expect(cache.load('b1')).rejects.toBeInstanceOf(HttpError);
    expect((await cache.load('b1')).id).toEqual('b1');

    expect(mocks.loadProjection).toHaveBeenCalledTimes(2);
  });

  /** One per page: a board edited in the editor has to come back changed on the next visit. */
  it('holds nothing for another cache', async () => {
    await new BoardCache().load('b1');
    await new BoardCache().load('b1');

    expect(mocks.loadProjection).toHaveBeenCalledTimes(2);
  });
});
