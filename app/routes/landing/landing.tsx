import { IsRestoringProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { environment } from '../../../src/environments/environment';
import { api, features } from '../../app-services';
import { crawlMeta } from '../../crawl/crawl-meta';
import { unwrap } from '../../http/http-error';
import { useValue } from '../../store';
import type { Route } from './+types/landing';
import { ClassicLanding } from './classic-landing';
import { landingRedirectGuard } from './landing-guard';
import { NewLanding } from './new-landing';

/** The page's title, description and canonical link, from the indexable pages both apps share. */
export function meta({ location }: Route.MetaArgs) {
  return crawlMeta('/', location.pathname);
}

/**
 * Run once, as the page is prerendered. The new page sells the AI projection only where the BFF
 * serves it, and a reader without JavaScript is to get the page it will actually serve
 * (`/premium`'s loader says the same); the classic page asks nothing. A route with a loader is
 * also what React Router draws into the prerendered file, rather than an empty page.
 */
export async function loader() {
  const page = { open: false, aiProjectionServed: false };
  if (!environment.newLandingEnabled) {
    return page;
  }
  try {
    const flags = await unwrap(api.GET('/api/v1/features'));
    return { ...page, aiProjectionServed: flags.aiProjection };
  } catch {
    return page;
  }
}

/**
 * Who is sent on from here, before the page reads anything: `landingRedirectGuard`. It runs on the
 * document's first page too (`hydrate`), over the prerendered page, which stays on screen
 * meanwhile, and the page reads the player pool once the visitor is let through (`open`).
 */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await landingRedirectGuard(request);
  return { open: true, aiProjectionServed: null };
}
clientLoader.hydrate = true as const;

/**
 * `/`: the landing page, prerendered signed out and indexable. The rewritten page sits behind
 * NEW_LANDING_ENABLED so an environment can switch it off; off, the page as it shipped before the
 * rewrite is served.
 */
export default function Landing({ loaderData }: Route.ComponentProps) {
  // The build's answer stands until the browser's own read has landed, so the page hydrates on
  // what it was rendered with; the loader's second answer, once the guard is through, has none.
  const [servedAtBuild] = useState(loaderData.aiProjectionServed);
  const { settled, flags } = useValue(features.snapshot);
  const aiProjectionServed = settled ? flags.aiProjection : (servedAtBuild ?? false);
  // Every read of the page waits for the guard, as Angular creates the page only once its guard
  // has let the visitor through: a signed-in reader on their way home reads nothing here.
  return (
    <IsRestoringProvider value={!loaderData.open}>
      {environment.newLandingEnabled ? (
        <NewLanding aiProjectionServed={aiProjectionServed} />
      ) : (
        <ClassicLanding />
      )}
    </IsRestoringProvider>
  );
}
