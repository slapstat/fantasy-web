import { skipToken, useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { CreateProjectionRequest } from '../../src/app/api/models/create-projection-request';
import type { RestOfSeasonStatusResponse } from '../../src/app/api/models/rest-of-season-status-response';
import { presetsInSeason, servedPresets } from '../../src/app/services/offered-presets';
import { api, features } from '../app-services';
import { unwrap } from '../http/http-error';
import { useValue } from '../store';

/**
 * TanStack Query's key for whether a season is under way for the model: Angular's
 * `RestOfSeasonService`, provided in root, so asked once for the whole app rather than once per
 * visit, by every page that reads it.
 */
export const restOfSeasonKey = ['rest-of-season', 'status'] as const;

/** Whether a season is under way for the model. */
export async function restOfSeasonStatus(): Promise<RestOfSeasonStatusResponse> {
  return unwrap(api.GET('/api/v1/projection-model/rest-of-season/status'));
}

/** What a page that lists presets reads of the season: Angular's `RestOfSeasonService`. */
export interface RestOfSeason {
  /** False until the answer lands, so the preset is never shown and then taken away. */
  readonly available: boolean;
  /**
   * The presets this environment offers right now: what the BFF serves, less the rest of the
   * season while there is none (`offered-presets.ts`, which Angular's services read too).
   */
  readonly offeredPresets: <T extends { readonly source: CreateProjectionRequest['source'] }>(
    presets: readonly T[],
  ) => readonly T[];
}

/**
 * Angular's `RestOfSeasonService` over the runtime flags: the season's status is asked only where
 * the BFF serves the AI projection, once for the app, and a failed read stays failed and leaves the
 * preset unoffered, as it does there.
 */
export function useRestOfSeason(): RestOfSeason {
  const { flags } = useValue(features.snapshot);
  const status = useQuery({
    queryKey: restOfSeasonKey,
    queryFn: flags.aiProjection ? restOfSeasonStatus : skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
    retryOnMount: false,
  });
  // Angular's resource has no value while the model is not served (its params are undefined).
  const available = flags.aiProjection && status.data !== undefined && status.data.available;
  const { aiProjection, restOfSeasonPreset } = flags;
  // The same function until one of the three answers moves, so a page can keep what it offered
  // until then, as a computed over Angular's signals does.
  const offeredPresets = useCallback(
    <T extends { readonly source: CreateProjectionRequest['source'] }>(presets: readonly T[]) =>
      presetsInSeason(servedPresets(presets, { aiProjection, restOfSeasonPreset }), available),
    [aiProjection, restOfSeasonPreset, available],
  );
  return { available, offeredPresets };
}
