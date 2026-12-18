import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html' with { loader: 'text' };
import { routes } from '../app.routes';
import { DESCRIPTION, INDEXABLE } from './crawl-tags';
import { HOME_DESCRIPTION, HOME_TITLE, INDEXABLE_PAGES } from './crawl-pages';
import { REACT_ROUTES, routeKey } from './route-owners';

/**
 * React's pages take their crawl tags from this list, Angular's from their routes. The two have to
 * say the same, or a page would change its title, or drop out of search results, on the day it
 * moves from one app to the other.
 */
describe('the indexable pages', () => {
  const indexable = routes.filter((route) => route.data?.[INDEXABLE] === true);

  // A page React serves has left app.routes.ts for a stub, which marks nothing: this list alone
  // makes it indexable.
  it('are exactly the routes Angular marks indexable and the pages React serves of them', () => {
    const byText = (a: string, b: string) => a.localeCompare(b);
    const angular = indexable.map((route) => routeKey(route.path ?? ''));
    const react = Object.keys(INDEXABLE_PAGES).filter((route) => REACT_ROUTES.includes(route));

    expect([...angular, ...react].sort(byText)).toEqual(
      [...Object.keys(INDEXABLE_PAGES)].sort(byText),
    );
  });

  it("give each route Angular's title and description for it", () => {
    for (const route of indexable) {
      const page = INDEXABLE_PAGES[routeKey(route.path ?? '')];
      const description: unknown = route.data?.[DESCRIPTION];

      expect(route.title ?? HOME_TITLE).toEqual(page.title);
      expect(description ?? HOME_DESCRIPTION).toEqual(page.description);
    }
  });

  it("give the home page index.html's own title and description", () => {
    expect(/<title>([^<]*)<\/title>/.exec(indexHtml)?.[1]).toEqual(HOME_TITLE);
    expect(/<meta\s+name="description"\s+content="([^"]*)"/.exec(indexHtml)?.[1]).toEqual(
      HOME_DESCRIPTION,
    );
  });
});
