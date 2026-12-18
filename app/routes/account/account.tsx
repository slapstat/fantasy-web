import { toPremium } from '../premium/to-premium';
import type { Route } from './+types/account';

/**
 * The old subscription page's address, kept as a way to /premium (`to-premium.ts` says how): a
 * checkout created before the move still returns to `/account?checkout=success`.
 */
export function clientLoader(args: Route.ClientLoaderArgs) {
  return toPremium(args);
}

export default function Account() {
  return null;
}
