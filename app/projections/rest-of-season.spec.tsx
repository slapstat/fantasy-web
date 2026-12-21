import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { PRESETS } from '../../src/app/models/preset';
import { api, features } from '../app-services';
import { NO_FEATURES } from '../features/features';
import { WithQueryClient } from '../testing/with-query-client';
import { useRestOfSeason } from './rest-of-season';

// Angular's RestOfSeasonService over the runtime flags: the presets a page lists, as the BFF's
// switches and the season's status decide them (rest-of-season.service.spec.ts holds the service).

describe('useRestOfSeason', () => {
  let available: boolean;
  let status: MockInstance;

  const setFlags = (aiProjection: boolean, restOfSeasonPreset: boolean) =>
    features.snapshot.set({
      settled: true,
      flags: { ...NO_FEATURES, aiProjection, restOfSeasonPreset },
    });

  const offered = (result: { current: ReturnType<typeof useRestOfSeason> }) =>
    result.current.offeredPresets(PRESETS).map((preset) => preset.id);

  beforeEach(() => {
    available = true;
    status = vi.spyOn(api, 'GET').mockImplementation((() =>
      Promise.resolve({
        data: { available },
        response: new Response(null, { status: 200 }),
      })) as never);
  });

  it('offers the rest of the season where both switches are on and a season is under way', async () => {
    setFlags(true, true);
    const { result } = renderHook(() => useRestOfSeason(), { wrapper: WithQueryClient });

    // Not before the answer: the preset would be shown and then taken away.
    expect(offered(result)).toEqual(['last_season', 'model']);
    await waitFor(() => expect(result.current.available).toBe(true));
    expect(offered(result)).toEqual(['last_season', 'model', 'rest_of_season']);
    expect(status).toHaveBeenCalledWith('/api/v1/projection-model/rest-of-season/status');
  });

  it('leaves the rest of the season out between seasons', async () => {
    available = false;
    setFlags(true, true);
    const { result } = renderHook(() => useRestOfSeason(), { wrapper: WithQueryClient });

    await waitFor(() => expect(status).toHaveBeenCalled());
    await act(() => Promise.resolve());
    expect(offered(result)).toEqual(['last_season', 'model']);
  });

  it('leaves it out where its own switch is off', async () => {
    setFlags(true, false);
    const { result } = renderHook(() => useRestOfSeason(), { wrapper: WithQueryClient });

    await waitFor(() => expect(result.current.available).toBe(true));
    expect(offered(result)).toEqual(['last_season', 'model']);
  });

  it('asks nothing and offers no model preset where the AI projection is not served', () => {
    setFlags(false, true);
    const { result } = renderHook(() => useRestOfSeason(), { wrapper: WithQueryClient });

    expect(offered(result)).toEqual(['last_season']);
    expect(result.current.available).toBe(false);
    expect(status).not.toHaveBeenCalled();
  });

  it('keeps the same answer until one of the three it reads moves', async () => {
    setFlags(true, true);
    const { result, rerender } = renderHook(() => useRestOfSeason(), {
      wrapper: WithQueryClient,
    });
    await waitFor(() => expect(result.current.available).toBe(true));
    const first = result.current.offeredPresets;

    rerender();
    expect(result.current.offeredPresets).toBe(first);

    act(() => setFlags(true, false));
    expect(result.current.offeredPresets).not.toBe(first);
  });
});
