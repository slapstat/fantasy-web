import type { MetaDescriptor } from 'react-router';
import {
  HOME_DESCRIPTION,
  HOME_TITLE,
  INDEXABLE_PAGES,
  SITE_ORIGIN,
} from '../../src/app/shared/crawl-pages';

/** A page's own title and search snippet, for a page search engines are kept away from. */
export interface OwnTags {
  readonly title?: string;
  readonly description?: string;
}

/**
 * The crawl tags of a React page, for its route's `meta` export: what Angular's `initCrawlTags`
 * sets on every navigation. A page in `INDEXABLE_PAGES` (shared with Angular's routes) answers
 * with its title, its description and a canonical link without the query; every other page is
 * marked noindex with no canonical, under its own title and description or else the home
 * page's. A new page stays out of search results until someone decides it belongs there.
 *
 * @param route the page's route as `route-owners.json` names it (`/privacy`)
 * @param pathname the page's path, from the `location` React Router hands `meta`
 */
export function crawlMeta(
  route: string | null,
  pathname: string,
  own: OwnTags = {},
): MetaDescriptor[] {
  const page = route === null ? undefined : INDEXABLE_PAGES[route];
  const title = page?.title ?? own.title ?? HOME_TITLE;
  const description = page?.description ?? own.description ?? HOME_DESCRIPTION;
  const tags: MetaDescriptor[] = [
    { title },
    { property: 'og:title', content: title },
    { name: 'twitter:title', content: title },
    { name: 'description', content: description },
    { property: 'og:description', content: description },
    { name: 'twitter:description', content: description },
  ];
  // A canonical on a noindex page gives Google two opposite signals, so it gets only the one.
  return page
    ? [...tags, { tagName: 'link', rel: 'canonical', href: SITE_ORIGIN + routerPath(pathname) }]
    : [...tags, { name: 'robots', content: 'noindex' }];
}

/**
 * The path as Angular's router writes it, which is what Angular's canonical link is made of: no
 * trailing slash. nginx serves a page at `/privacy/` as at `/privacy`, and the prerendered page's
 * canonical, written for `/privacy`, has to be what the browser renders for either, or hydrating
 * it changes the tag.
 */
function routerPath(pathname: string): string {
  let path = pathname;
  while (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  return path;
}
