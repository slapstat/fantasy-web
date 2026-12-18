import { toPremium } from '../premium/to-premium';
import type { Route } from './+types/pricing';

/** The old pricing page's address, kept as a way to /premium (`to-premium.ts` says how). */
export function clientLoader(args: Route.ClientLoaderArgs) {
  return toPremium(args);
}

export default function Pricing() {
  return null;
}
