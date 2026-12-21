import { TierPosition } from '../services/tier';

/** One position's line in the tier strip: the best tier left there, and how much of it. */
export interface TierStripEntry {
  readonly position: TierPosition;
  readonly tier: number;
  readonly remaining: number;
  /** Whether the roster still has a slot this position could fill. */
  readonly needed: boolean;
}
