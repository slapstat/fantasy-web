import type { CreateProjectionRequest } from '../api/models/create-projection-request';
import { MODEL_SOURCES, REST_OF_SEASON_PRESET_SOURCE } from '../models/ai-projection';

/**
 * Which presets a page may offer, framework-free so that both apps ask the same question: Angular's
 * `FeatureService` and `RestOfSeasonService` wrap these, and React's draft picker reads them
 * (`app/projections/rest-of-season.ts`). The comments on the two Angular services say why each
 * filter is there.
 */

/**
 * What the BFF's `GET /features` says of the presets: whether the model is served at all, and
 * whether the rest of the season has its own switch on.
 */
export interface PresetFeatures {
  readonly aiProjection: boolean;
  readonly restOfSeasonPreset: boolean;
}

type Sourced = { readonly source: CreateProjectionRequest['source'] };

/**
 * `FeatureService.offeredPresets`: everything but the model-seeded presets where the AI projection
 * is not served, and everything but the rest of the season where that preset is switched off on
 * its own.
 */
export function servedPresets<T extends Sourced>(
  presets: readonly T[],
  features: PresetFeatures,
): readonly T[] {
  return presets.filter((preset) => serves(preset.source ?? '', features));
}

/**
 * `RestOfSeasonService.offeredPresets`, applied to what the BFF serves: the rest of the season
 * only while a season is under way for the model.
 */
export function presetsInSeason<T extends Sourced>(
  presets: readonly T[],
  seasonUnderWay: boolean,
): readonly T[] {
  return presets.filter(
    (preset) => preset.source !== REST_OF_SEASON_PRESET_SOURCE || seasonUnderWay,
  );
}

function serves(source: string, features: PresetFeatures): boolean {
  if (!MODEL_SOURCES.includes(source)) {
    return true;
  }
  if (!features.aiProjection) {
    return false;
  }
  return source !== REST_OF_SEASON_PRESET_SOURCE || features.restOfSeasonPreset;
}
