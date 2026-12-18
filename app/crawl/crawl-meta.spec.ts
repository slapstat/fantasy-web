import { describe, expect, it } from 'vitest';
import { INDEXABLE_PAGES } from '../../src/app/shared/crawl-pages';
import { crawlMeta } from './crawl-meta';

const tag = (tags: ReturnType<typeof crawlMeta>, key: string, value: string) =>
  tags.find((descriptor) => (descriptor as Record<string, unknown>)[key] === value);

describe('crawlMeta', () => {
  it.each(Object.keys(INDEXABLE_PAGES))(
    "gives the indexable page %s Angular's title, description and canonical link",
    (route) => {
      const tags = crawlMeta(route, route);
      const page = INDEXABLE_PAGES[route];

      expect(tags).toContainEqual({ title: page.title });
      expect(tag(tags, 'property', 'og:title')).toEqual({
        property: 'og:title',
        content: page.title,
      });
      expect(tag(tags, 'name', 'twitter:title')).toEqual({
        name: 'twitter:title',
        content: page.title,
      });
      expect(tag(tags, 'name', 'description')).toEqual({
        name: 'description',
        content: page.description,
      });
      expect(tag(tags, 'rel', 'canonical')).toEqual({
        tagName: 'link',
        rel: 'canonical',
        href: `https://slapstat.com${route}`,
      });
      expect(tag(tags, 'name', 'robots')).toBeUndefined();
    },
  );

  it('links the page without a trailing slash, as Angular does, whichever address it was read at', () => {
    expect(tag(crawlMeta('/privacy', '/privacy/'), 'rel', 'canonical')).toEqual({
      tagName: 'link',
      rel: 'canonical',
      href: 'https://slapstat.com/privacy',
    });
    expect(tag(crawlMeta('/', '/'), 'rel', 'canonical')).toEqual({
      tagName: 'link',
      rel: 'canonical',
      href: 'https://slapstat.com/',
    });
  });

  it('keeps every other page out of search results, with no canonical link', () => {
    const tags = crawlMeta('/projections/:id', '/projections/abc');

    expect(tag(tags, 'name', 'robots')).toEqual({ name: 'robots', content: 'noindex' });
    expect(tag(tags, 'rel', 'canonical')).toBeUndefined();
  });

  it("gives a page with no title of its own the home page's", () => {
    const tags = crawlMeta(null, '/anything');

    expect(tags).toContainEqual({ title: INDEXABLE_PAGES['/'].title });
    expect(tag(tags, 'name', 'description')?.['content' as never]).toEqual(
      INDEXABLE_PAGES['/'].description,
    );
  });

  it('gives a page that is not indexed its own title and description when it has them', () => {
    const tags = crawlMeta('/admin', '/admin', { title: 'Admin - SlapStat', description: 'Sync' });

    expect(tags).toContainEqual({ title: 'Admin - SlapStat' });
    expect(tag(tags, 'property', 'og:description')).toEqual({
      property: 'og:description',
      content: 'Sync',
    });
    expect(tag(tags, 'name', 'robots')).toEqual({ name: 'robots', content: 'noindex' });
  });
});
