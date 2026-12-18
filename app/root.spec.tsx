import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub, data } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../src/index.html?raw';
import {
  NAVIGATION_FAILED_MESSAGE,
  RELOADED_KEY,
  STALE_BUILD_FAILED_MESSAGE,
} from '../src/app/shared/stale-build';
import { crawlMeta } from './crawl/crawl-meta';

// Meta, Links and Scripts read the build's manifest, which only a real build has; the document's
// own tags are what is compared here.
vi.mock('react-router', async (original) => ({
  ...(await original<typeof import('react-router')>()),
  Meta: () => null,
  Links: () => null,
  Scripts: () => null,
}));

const { default: Root, ErrorBoundary, Layout, noscriptOf } = await import('./root');

const byText = (a: string, b: string) => a.localeCompare(b);

/** A tag as a browser reads it: its name and attributes, a relative address made absolute. */
function described(element: Element): string {
  const attributes = [...element.attributes]
    .map(({ name, value }) => {
      const absolute = (name === 'href' || name === 'src') && !/^[a-z]+:/.test(value);
      return `${name}=${absolute ? new URL(value, 'https://slapstat.com/').pathname : value}`;
    })
    .toSorted(byText);
  return `${element.tagName.toLowerCase()} ${attributes.join(' ')}`;
}

const head = (html: string) =>
  [...new DOMParser().parseFromString(html, 'text/html').head.querySelectorAll('meta, link')].map(
    described,
  );

/** The meta tags a page's `meta` export writes (`crawlMeta`), by their name or property. */
const PER_PAGE = crawlMeta(null, '/').flatMap((tag) => {
  const { name, property } = tag as { name?: string; property?: string };
  if (name) {
    return [`name=${name}`];
  }
  return property ? [`property=${property}`] : [];
});
const perPage = (tag: string) =>
  tag.startsWith('meta ') && PER_PAGE.some((key) => tag.split(' ').includes(key));

describe('the document', () => {
  const layout = renderToStaticMarkup(
    <Layout>
      <main />
    </Layout>,
  );

  it("has every tag of Angular's index.html head, but those each page writes for itself", () => {
    const angular = head(indexHtml).filter((tag) => !perPage(tag));

    expect(head(layout).toSorted(byText)).toEqual(angular.toSorted(byText));
  });

  it("leaves to each page only tags it writes, with the home page's values by default", () => {
    const angular = head(indexHtml).filter(perPage);

    expect(angular).toHaveLength(5);
    for (const tag of angular) {
      const key = PER_PAGE.find((each) => tag.split(' ').includes(each)) ?? '';
      const [attribute, value] = key.split('=');
      const written = crawlMeta(null, '/').find(
        (each) => (each as Record<string, unknown>)[attribute] === value,
      ) as { content: string };
      expect(tag, key).toContain(`content=${written.content}`);
    }
  });

  it("is English, as Angular's is", () => {
    expect(layout).toMatch(/^<html lang="en">/);
    expect(indexHtml).toContain('<html lang="en">');
  });

  it("has no <base>: React Router resolves its own links, and the icons' addresses are absolute", () => {
    expect(layout).not.toContain('<base');
  });

  it('tells a client that runs no JavaScript what SlapStat is, as index.html does', () => {
    expect(noscriptOf(indexHtml)).toContain('needs JavaScript turned on');
  });
});

describe('the root route', () => {
  beforeEach(() => sessionStorage.clear());

  it('spends the one reload for a stale build once a page has rendered', async () => {
    sessionStorage.setItem(RELOADED_KEY, '1');
    const Stub = createRoutesStub([
      { path: '/', Component: Root, children: [{ index: true, Component: () => <p>page</p> }] },
    ]);

    render(<Stub initialEntries={['/']} />);

    expect(await screen.findByText('page')).toBeTruthy();
    expect(sessionStorage.getItem(RELOADED_KEY)).toBeNull();
  });
});

describe('the error boundary', () => {
  const failing = (error: unknown) =>
    createRoutesStub([
      {
        path: '/',
        Component: () => <p>page</p>,
        ErrorBoundary,
        loader: () => {
          throw error;
        },
      },
    ]);

  it("says a page could not be opened, in Angular's words", async () => {
    const Stub = failing(new Error('boom'));

    render(<Stub initialEntries={['/']} />);

    expect((await screen.findByRole('alert')).textContent).toBe(NAVIGATION_FAILED_MESSAGE);
  });

  it('says to refresh when the build the page needs is gone', async () => {
    const Stub = failing(new TypeError('Failed to fetch dynamically imported module: /x.js'));

    render(<Stub initialEntries={['/']} />);

    expect((await screen.findByRole('alert')).textContent).toBe(STALE_BUILD_FAILED_MESSAGE);
  });

  it("shows a page React has no route for as Angular's not-found page does", async () => {
    const Stub = failing(data(null, { status: 404 }));

    render(<Stub initialEntries={['/']} />);

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the home page' }).getAttribute('href')).toBe(
      '/',
    );
  });
});
