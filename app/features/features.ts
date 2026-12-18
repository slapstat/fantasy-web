import type { components } from '../api/schema';
import { createStore, type Store } from '../store';

export type Features = components['schemas']['FeaturesResponse'];

/** What a page reads of the runtime flags; replaced, never changed in place. */
export interface FeaturesSnapshot {
  /**
   * Whether the answer is in, or has failed. A page that takes one of two paths by a feature waits
   * for this, rather than take the path the default points at and then switch.
   */
  readonly settled: boolean;
  readonly flags: Features;
}

/** Every feature off: the answer until the BFF's lands, and the answer if it never does. */
export const NO_FEATURES: Features = {
  aiProjection: false,
  whosHotAvailableFilter: false,
  restOfSeasonPreset: false,
  draftAnalysis: false,
  startBench: false,
  playerScout: false,
  playerScoutPositionAdjusted: false,
  playerScoutTrades: false,
  roleChanges: false,
};

export interface FeaturesStore {
  readonly snapshot: Store<FeaturesSnapshot>;
  /** Reads GET /api/v1/features, once per page load however often it is asked. */
  load(): Promise<void>;
}

/**
 * What the BFF says this environment serves, read once per page load: React's counterpart of
 * Angular's `FeatureService`. The BFF is the only place these are decided, and it enforces the
 * same answer at the endpoints behind each feature.
 *
 * A failed read is not surfaced, as in `FeatureService`: it leaves every feature unoffered, which
 * is what the server would answer anyway if it is unreachable, and every page that offers one has
 * its own load against the same BFF that shows the outage.
 */
export function createFeatures(read: () => Promise<Features>): FeaturesStore {
  const snapshot = createStore<FeaturesSnapshot>({ settled: false, flags: NO_FEATURES });
  let loading: Promise<void> | null = null;
  return {
    snapshot,
    load() {
      loading ??= read().then(
        (flags) => snapshot.set({ settled: true, flags }),
        () => snapshot.set({ settled: true, flags: NO_FEATURES }),
      );
      return loading;
    },
  };
}
