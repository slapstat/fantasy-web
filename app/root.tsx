import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  useLocation,
  useNavigate,
} from 'react-router';
import indexHtml from '../src/index.html?raw';
// The app's global styles, angular.json's `styles`: every page and the shell read them.
// eslint-disable-next-line no-restricted-imports -- what the pages not yet moved stand on (DESIGN.md)
import '../src/styles.css';
import {
  clearStaleBuildReload,
  isStaleBuildError,
  NAVIGATION_FAILED_MESSAGE,
  STALE_BUILD_FAILED_MESSAGE,
} from '../src/app/shared/stale-build';
import type { Route } from './+types/root';
import { connectNavigation } from './app-services';
import { crawlMeta } from './crawl/crawl-meta';
import { queryClient } from './http/query-client';

/** What a page tells a client that runs no JavaScript: src/index.html's `<noscript>`. */
export function noscriptOf(html: string): string {
  return /<noscript>([\s\S]*?)<\/noscript>/.exec(html)?.[1] ?? '';
}

/**
 * Rendered into the document when it is built only: the browser that hydrates runs scripts and
 * never shows it, so the client bundle need not carry it.
 */
const NOSCRIPT = import.meta.env.SSR ? noscriptOf(indexHtml) : '';

/**
 * The document every React page shares, with the head of Angular's src/index.html, so a page reads
 * the same to a browser, a search engine and a link preview whichever app serves it (root.spec.tsx
 * holds the two together). Two differences no reader sees: no `<base href>`, since React Router
 * resolves its own links, and the icons by absolute path, which is what Angular's relative ones
 * resolve to under that base. The title, the description and the crawl tags are each page's own
 * (`crawlMeta`), and `<Meta />` writes them. No `<ScrollRestoration>`, and no scrolling of React's
 * own: Angular's router sets no scrolling (`withInMemoryScrolling` is not in app.config.ts), so a
 * link keeps the window where it was, Back and Forward leave it to the browser, which puts it back
 * where it was, and only a page load with a fragment scrolls to it, which the browser does too.
 */
export function Layout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0F3460" />
        <meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
        <Meta />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="SlapStat" />
        <meta property="og:image" content="https://slapstat.com/og-image.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta
          property="og:image:alt"
          content="SlapStat - top-shelf tools for fantasy hockey managers"
        />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content="https://slapstat.com/og-image.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
        />
        <link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192" />
        <link rel="icon" type="image/x-icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <Links />
      </head>
      <body>
        {children}
        <noscript dangerouslySetInnerHTML={{ __html: NOSCRIPT }} suppressHydrationWarning />
        <Scripts />
      </body>
    </html>
  );
}

/**
 * The crawl tags of a page that sets none of its own: the home page's title and description,
 * kept out of search results like any page not listed as indexable.
 */
export function meta({ location }: Route.MetaArgs) {
  return crawlMeta(null, location.pathname);
}

export default function Root() {
  const navigate = useNavigate();
  const location = useLocation();

  // The session store moves the visitor (to the form, when a session runs out) through the router
  // from here on.
  useEffect(() => {
    connectNavigation((url) => void navigate(url));
  }, [navigate]);

  // A page that rendered means the tab runs a build that still exists: the one reload for a stale
  // build is spent, and a later deploy may use it again (Angular's initNavigationRecovery).
  useEffect(() => {
    try {
      clearStaleBuildReload();
    } catch {
      // A tab that refuses sessionStorage never marked a reload to clear.
    }
  }, [location]);

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}

/** Angular's index.csr.html shows an empty page until the app has started, and so does this. */
export function HydrateFallback() {
  return null;
}

/**
 * A page that could not be loaded or shown, in the words Angular uses for one; React Router
 * reports it (`reportRouteError`, entry.client.tsx). An address with no page is not one of them: the
 * catch-all draws it (routes/not-found).
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <main>
        <h1>Page not found</h1>
        <a href="/">Go to the home page</a>
      </main>
    );
  }
  return (
    <main>
      <p role="alert">
        {isStaleBuildError(error) ? STALE_BUILD_FAILED_MESSAGE : NAVIGATION_FAILED_MESSAGE}
      </p>
    </main>
  );
}
