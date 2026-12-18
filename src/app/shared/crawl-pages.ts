/**
 * The pages search engines may list, with the title and snippet each answers with: every other
 * page is marked noindex. Free of any framework, so Angular's routes (`app.routes.ts`, through
 * `shared/crawl-tags.ts`) and React's (`app/crawl/crawl-meta.ts`) read the one list, and a page
 * keeps its place in search results whichever app serves it. public/sitemap.xml has to list
 * exactly these (crawl-rules.spec.ts checks), and each but the home page needs a prerender.
 */

/** The address search engines should credit a page to, whichever deployment served it. */
export const SITE_ORIGIN = 'https://slapstat.com';

/** What src/index.html says, which describes the home page and is every other page's default. */
export const HOME_TITLE = 'SlapStat - Top-Shelf Tools for Fantasy Hockey Managers';
export const HOME_DESCRIPTION =
  "Fantasy hockey rankings and projections built around your league's scoring settings. Build your rankings, sync your league, and draft with confidence.";

export interface CrawlPage {
  readonly title: string;
  readonly description: string;
}

/** Keyed as `route-owners.json` keys a route: `/privacy` for `path: 'privacy'`. */
export const INDEXABLE_PAGES: Readonly<Record<string, CrawlPage>> = {
  '/': { title: HOME_TITLE, description: HOME_DESCRIPTION },
  '/privacy': {
    title: 'Privacy policy - SlapStat',
    description:
      'What SlapStat collects, why, who it is shared with, how long it is kept, and the rights you have over it.',
  },
  '/terms': {
    title: 'Terms and conditions - SlapStat',
    description:
      'The terms for using SlapStat and paying for Premium, including when a charge is refunded.',
  },
  '/register': {
    title: 'Create account - SlapStat',
    description:
      "Create a free SlapStat account to build fantasy hockey player rankings from your league's scoring settings and take them into your draft.",
  },
};
