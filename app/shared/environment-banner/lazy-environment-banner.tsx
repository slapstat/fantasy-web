import { deferredModule, useDeferWhen } from '../defer';
import type { EnvironmentBannerProps } from './environment-banner';

const useBanner = deferredModule(() => import('./environment-banner'));

/**
 * The staging banner, downloaded only where it shows: production never names itself staging, so
 * it never pays for the banner's code in the bundle every visitor loads first. Angular's
 * `<app-lazy-environment-banner>`, a `@defer` that a page rendered at build time leaves out.
 */
export function LazyEnvironmentBanner(props: EnvironmentBannerProps) {
  const shown = useDeferWhen(props.environmentName === 'staging');
  return (
    <app-lazy-environment-banner>{shown && <Loaded {...props} />}</app-lazy-environment-banner>
  );
}

function Loaded(props: EnvironmentBannerProps) {
  const banner = useBanner();
  return banner && <banner.default {...props} />;
}
