// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  claimedBy,
  directivesOf,
  inlineScriptHashes,
  locationsOf,
  MARKER,
  onlyRedirects,
  reactPolicy,
  renderNginxConf,
} from './render-nginx-routes';

const nginxConf = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8');

const CONTEXT = 'window.__reactRouterContext = {"ssr":false};';
const MODULES = 'import "/react-assets/manifest-1.js";';
const SPA_PAGE =
  `<!DOCTYPE html><html><head><link rel="modulepreload" href="/react-assets/root-1.js"/></head>` +
  `<body><script>${CONTEXT}</script><script type="module" async="">${MODULES}</script>` +
  `<script src="/react-assets/entry-1.js"></script></body></html>`;

const sha256 = (script: string) =>
  `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`;

/** The block of the location that opens with `opening` in a rendered config. */
function block(rendered: string, opening: string): string {
  const start = rendered.indexOf(`${opening} {`);
  expect(start).toBeGreaterThan(-1);
  return rendered.slice(start, rendered.indexOf('\n    }', start));
}

describe('renderNginxConf', () => {
  const html = { 'index.html': SPA_PAGE };
  const rendered = renderNginxConf(nginxConf, ['/privacy', '/drafts/:id'], html, {});

  it('changes nothing but the marker line while React owns no route', () => {
    const empty = renderNginxConf(nginxConf, [], html, {});
    const [before, after] = nginxConf.split(`    ${MARKER}\n`);

    expect(empty.startsWith(before)).toBe(true);
    expect(empty.endsWith(after)).toBe(true);
    expect(empty).not.toContain(MARKER);
    expect(
      empty
        .slice(before.length)
        .split('\n')
        .filter((line) => line.trim().startsWith('location ')),
    ).toEqual([]);
  });

  it("sends each route to React's build: a prerendered one to its own page, the rest to the SPA page", () => {
    const withPrerendered = renderNginxConf(
      nginxConf,
      ['/privacy', '/drafts/:id', '/terms'],
      { 'index.html': SPA_PAGE, 'privacy/index.html': SPA_PAGE },
      {},
    );
    for (const [opening, file] of [
      ['location ~ ^/privacy/?$', '/privacy/index.html'],
      ['location ~ ^/drafts/[^/]+/?$', '/index.html'],
      ['location ~ ^/terms/?$', '/index.html'],
    ]) {
      const route = block(withPrerendered, opening);
      expect(route, opening).toContain('root /usr/share/nginx/react;');
      expect(route, opening).toContain(`try_files ${file} =404;`);
    }
  });

  it("serves React Router's __spa-fallback.html, the SPA page it writes once / is prerendered", () => {
    const route = block(
      renderNginxConf(
        nginxConf,
        ['/drafts/:id'],
        { 'index.html': SPA_PAGE, '__spa-fallback.html': SPA_PAGE },
        {},
      ),
      'location ~ ^/drafts/[^/]+/?$',
    );

    expect(route).toContain('try_files /__spa-fallback.html =404;');
  });

  it('refuses a route the build has no page for', () => {
    expect(() =>
      renderNginxConf(nginxConf, ['/terms'], { 'privacy/index.html': SPA_PAGE }, {}),
    ).toThrow(/no page for \/terms/);
  });

  it("gives a React page every header of Angular's pages", () => {
    const angular = directivesOf(nginxConf, 'location /').filter((line) =>
      line.startsWith('add_header '),
    );
    const route = block(rendered, 'location ~ ^/privacy/?$');

    expect(angular).toContain('add_header Cache-Control "no-cache";');
    for (const line of angular) {
      expect(route).toContain(line.replace('$csp', '$react_csp'));
    }
    expect(route).not.toMatch(/\$csp\b/);
  });

  it('answers a POST with the page by sending it back to its own address, not to the file', () => {
    // Angular's `error_page 405 =200 $uri` would send it to /index.html, which the .html location
    // serves from Angular's build.
    expect(directivesOf(nginxConf, 'location /')).toContain('error_page 405 =200 $uri;');
    const route = block(rendered, 'location ~ ^/privacy/?$');

    expect(route.indexOf('set $react_page $uri;')).toBeLessThan(
      route.indexOf('error_page 405 =200 $react_page;'),
    );
    expect(route).toContain('error_page 405 =200 $react_page;');
    expect(route).not.toContain('error_page 405 =200 $uri;');
  });

  it("allows exactly the inline scripts of React's pages, and still no other inline script", () => {
    const policy = /set \$react_csp "([^"]*)";/.exec(rendered)?.[1] ?? '';
    const scriptSrc = /script-src ([^;]*)/.exec(policy)?.[1] ?? '';

    const sources = scriptSrc.split(' ');
    expect(sources.slice(0, 1)).toEqual(["'self'"]);
    expect(new Set(sources.slice(1, -2))).toEqual(new Set([sha256(CONTEXT), sha256(MODULES)]));
    expect(sources.slice(-2)).toEqual([
      'https://accounts.google.com',
      'https://connect.facebook.net',
    ]);
    expect(scriptSrc).not.toContain('unsafe-inline');
    expect(policy).not.toContain('unsafe-eval');
  });

  it("keeps the rest of Angular's policy as it is", () => {
    const csp = /set \$csp "([^"]*)";/.exec(nginxConf)?.[1] ?? '';
    const policy = /set \$react_csp "([^"]*)";/.exec(rendered)?.[1] ?? '';

    expect(policy.replace(/ 'sha256-[^']+'/g, '')).toBe(csp);
  });

  it('allows the scripts of every page React built, prerendered ones included', () => {
    const data = 'window.__reactRouterContext.streamController.enqueue("[]");';
    const prerendered = SPA_PAGE.replace('</body>', `<script>${data}</script></body>`);
    const both = renderNginxConf(
      nginxConf,
      [],
      { '__spa-fallback.html': SPA_PAGE, 'privacy/index.html': prerendered },
      {},
    );

    expect(both).toContain(sha256(data));
    expect(both.split(sha256(CONTEXT))).toHaveLength(2);
  });

  it("refuses a route a location of nginx.conf answers first, so React's would never be reached", () => {
    expect(() => renderNginxConf(nginxConf, ['/__share-preview/:token'], html, {})).toThrow(
      /answers \/__share-preview\/x ahead of React's \/__share-preview\/:token/,
    );
    expect(() => renderNginxConf(nginxConf, ['/ingest/:path'], html, {})).toThrow(
      /location \^~ \/ingest\//,
    );
    const servesAPage = nginxConf.replace(
      '    location = /refunds {',
      '    location = /privacy {\n        try_files /privacy.html =404;\n    }\n\n    location = /refunds {',
    );
    expect(() => renderNginxConf(servesAPage, ['/privacy'], html, {})).toThrow(
      /location = \/privacy" answers \/privacy ahead of React's \/privacy/,
    );
  });

  it('lets React have an old address nginx.conf only redirects, which a page load still gets', () => {
    // nginx answers /refunds with its 301 before either app, as it did while the route was
    // Angular's; React's route carries the same redirect for a link followed inside the app.
    const withRedirect = renderNginxConf(nginxConf, ['/refunds'], html, {});

    expect(withRedirect.indexOf('location = /refunds {')).toBeGreaterThan(-1);
    expect(withRedirect.indexOf('location = /refunds {')).toBeLessThan(
      withRedirect.indexOf('location ~ ^/refunds/?$ {'),
    );
    expect(block(withRedirect, 'location = /refunds')).toContain('return 301 "/terms#refunds";');
  });

  it('gives React the shared board, and leaves its crawler preview and its card with the BFF', () => {
    const shared = renderNginxConf(nginxConf, ['/s/:token'], html, {});
    const inOrder = locationsOf(shared);

    expect(claimedBy(inOrder, '/s/abc_-1')?.path).toBe('^/s/[^/]+/?$');
    expect(claimedBy(inOrder, '/__share-preview/abc')?.path).toContain('__share-preview');
    expect(claimedBy(inOrder, '/s/abc/og-image.png')?.path).toContain('card_token');
    // The server's own rewrite, ahead of every location. It ends the server's `set` lines too, so
    // the ones the preview's headers read have to come before it.
    const hop = shared.indexOf('if ($is_link_crawler) {');
    expect(shared.slice(hop)).toMatch(
      /^if \(\$is_link_crawler\) \{\s+rewrite \^\/s\/\(\[A-Za-z0-9_-\]\+\)\$ \/__share-preview\/\$1 last;\s+\}/,
    );
    expect(shared.indexOf('    set $csp "')).toBeLessThan(hop);
    expect(shared.indexOf('    set $robots_tag "')).toBeLessThan(hop);
  });

  it('refuses to give React the not-found page while Angular serves any page', () => {
    expect(() =>
      renderNginxConf(nginxConf, ['/'], html, { '/': 'react', '/home': 'angular', '*': 'react' }),
    ).toThrow(/while Angular serves \/home/);
  });

  describe("once every page is React's, the not-found page with them", () => {
    const whole = renderNginxConf(
      nginxConf,
      ['/', '/privacy'],
      { '__spa-fallback.html': SPA_PAGE, 'index.html': SPA_PAGE, 'privacy/index.html': SPA_PAGE },
      { '/': 'react', '/privacy': 'react', '*': 'react' },
    );

    it('serves the landing page its own prerendered file', () => {
      const landing = block(whole, 'location ~ ^/$');
      expect(landing).toContain('root /usr/share/nginx/react;');
      expect(landing).toContain('try_files /index.html =404;');
    });

    it("answers an address no page and no file has with React's SPA page", () => {
      expect(block(whole, 'location /')).toContain('try_files $uri @react_not_found;');
      const notFound = block(whole, 'location @react_not_found');
      expect(notFound).toContain('root /usr/share/nginx/react;');
      expect(notFound).toContain('/__spa-fallback.html');
      expect(notFound).toContain('add_header X-Frame-Options');
    });

    it("never serves Angular's documents, by name either", () => {
      expect(block(whole, String.raw`location ~ \.html$`)).toContain('@react_not_found;');
      expect(whole).not.toMatch(/try_files[^;]*index\.csr\.html/);
    });
  });

  it('refuses a config without its marker, or with two', () => {
    expect(() => renderNginxConf(nginxConf.replace(MARKER, ''), [], html, {})).toThrow(/has 0/);
    expect(() =>
      renderNginxConf(nginxConf.replace(MARKER, `${MARKER}\n    ${MARKER}`), [], html, {}),
    ).toThrow(/has 2/);
  });
});

describe('inlineScriptHashes', () => {
  it('hashes each inline script as the browser does, and no script with a src', () => {
    expect(inlineScriptHashes(SPA_PAGE)).toEqual([sha256(CONTEXT), sha256(MODULES)]);
  });

  it('refuses an inline event handler, which no hash can allow', () => {
    expect(() => inlineScriptHashes('<link rel="stylesheet" href="/a.css" onload="go()">')).toThrow(
      /inline event handler/,
    );
  });

  it('refuses a javascript: address', () => {
    expect(() => inlineScriptHashes('<a href="javascript:void(0)">x</a>')).toThrow(/javascript:/);
  });

  it('reads an event handler inside a script as code, not as markup', () => {
    expect(inlineScriptHashes('<script>el.innerHTML = "<img onerror=x>";</script>')).toHaveLength(
      1,
    );
  });
});

describe('reactPolicy', () => {
  it('refuses a policy it cannot add to', () => {
    expect(() => reactPolicy('set $csp "default-src \'self\'";', [])).toThrow(/script-src/);
    expect(() => reactPolicy('server {}', [])).toThrow(/sets no \$csp/);
  });
});

describe('claimedBy', () => {
  const locations = locationsOf(nginxConf);

  it('reads every location nginx.conf has', () => {
    expect(locations).toContainEqual({ modifier: '=', path: '/pricing' });
    expect(locations).toContainEqual({ modifier: '^~', path: '/react-assets/' });
    expect(locations).toContainEqual({ modifier: '~*', path: String.raw`\.(?:js|css)$` });
    expect(locations).toContainEqual({ modifier: '', path: '/' });
  });

  it('leaves a page address to whichever location comes after them all', () => {
    expect(claimedBy(locations, '/privacy')).toBeNull();
    expect(claimedBy(locations, '/drafts/x/')).toBeNull();
  });

  it('tells an old address nginx.conf only redirects from a location that serves something', () => {
    expect(onlyRedirects(nginxConf, { modifier: '=', path: '/refunds' })).toBe(true);
    expect(onlyRedirects(nginxConf, { modifier: '=', path: '/pricing' })).toBe(true);
    expect(onlyRedirects(nginxConf, { modifier: '^~', path: '/ingest/' })).toBe(false);
    expect(onlyRedirects(nginxConf, { modifier: '~*', path: String.raw`\.(?:js|css)$` })).toBe(
      false,
    );
  });

  it("names the location that answers a script, a shared link's card or an old address", () => {
    expect(claimedBy(locations, '/main-1.JS')?.path).toBe(String.raw`\.(?:js|css)$`);
    expect(claimedBy(locations, '/s/abc/og-image.png')?.path).toContain('card_token');
    expect(claimedBy(locations, '/s/abc')).toBeNull();
    expect(claimedBy(locations, '/account')?.path).toBe('/account');
  });
});
