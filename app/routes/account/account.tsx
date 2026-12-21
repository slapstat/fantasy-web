import { toPremium } from '../premium/to-premium';

/**
 * The old subscription page's address, kept as a way to /premium (`to-premium.ts` says how): a
 * checkout created before the move still returns to `/account?checkout=success`.
 */
export const clientLoader = toPremium;

export default function Account() {
  return null;
}
