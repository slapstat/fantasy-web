import { session } from '../../app-services';
import { useValue } from '../../store';
import { deferredModule, useDeferWhen } from '../defer';

const useBanner = deferredModule(() => import('./unverified-banner'));

/**
 * The nudge to verify an address, downloaded only for a signed-in account that has not: everyone
 * else, signed out or verified, never pays for it in the bundle loaded first. Angular's
 * `<app-lazy-unverified-banner>`: once loaded it stays, and the banner itself decides whether it
 * shows.
 */
export function LazyUnverifiedBanner() {
  const { loggedIn, emailVerified } = useValue(session.snapshot);
  const shown = useDeferWhen(loggedIn && !emailVerified);
  return <app-lazy-unverified-banner>{shown && <Loaded />}</app-lazy-unverified-banner>;
}

function Loaded() {
  const banner = useBanner();
  return banner && <banner.default />;
}
