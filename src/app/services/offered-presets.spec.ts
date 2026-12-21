import { describe, expect, it } from 'vitest';
import { PRESETS } from '../models/preset';
import { presetsInSeason, servedPresets } from './offered-presets';

describe('offered presets', () => {
  const ids = (presets: readonly { id: string }[]) => presets.map((preset) => preset.id);

  it('offers every preset where the model and its rest of the season are both served', () => {
    expect(ids(servedPresets(PRESETS, { aiProjection: true, restOfSeasonPreset: true }))).toEqual([
      'last_season',
      'model',
      'rest_of_season',
    ]);
  });

  it('drops every model-seeded preset where the AI projection is not served', () => {
    expect(ids(servedPresets(PRESETS, { aiProjection: false, restOfSeasonPreset: true }))).toEqual([
      'last_season',
    ]);
  });

  it('drops the rest of the season alone where its own switch is off', () => {
    expect(ids(servedPresets(PRESETS, { aiProjection: true, restOfSeasonPreset: false }))).toEqual([
      'last_season',
      'model',
    ]);
  });

  it('offers the rest of the season only while a season is under way', () => {
    expect(ids(presetsInSeason(PRESETS, false))).toEqual(['last_season', 'model']);
    expect(ids(presetsInSeason(PRESETS, true))).toEqual(['last_season', 'model', 'rest_of_season']);
  });
});
