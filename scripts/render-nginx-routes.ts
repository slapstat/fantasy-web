/**
 * Writes the nginx config the web image serves: nginx.conf, with React's routes from
 * `route-owners.json` (docs/REACT-MIGRATION.md) and the Content-Security-Policy React's pages need
 * put in place of its `# @react-routes` line. The image's build stage runs it, after both builds:
 *
 *   node scripts/render-nginx-routes.ts nginx.conf dist/react/client dist/nginx.conf
 *
 * nginx.conf stays a config nginx loads on its own, the one CI checks; with no route React's, the
 * rendered one serves exactly what it does. With the not-found page React's too, no page is
 * Angular's: what is left of its build in the image is the files of public/. Every header is copied from nginx.conf's own `location
 * /`, the one that serves Angular's pages today, so a header changed there changes here with it.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  NOT_FOUND_ROUTE,
  REACT_ROUTES,
  ROUTE_OWNERS,
  routePattern,
} from '../src/app/shared/route-owners.ts';

/** Where the image keeps React's build, beside Angular's in `/usr/share/nginx/html`. */
export const REACT_ROOT = '/usr/share/nginx/react';

/** The line in nginx.conf this script replaces: the last thing in its server block. */
export const MARKER = '# @react-routes';

/** A `location` of nginx.conf, as far as deciding which one answers a URL needs. */
interface Location {
  readonly modifier: '=' | '^~' | '~' | '~*' | '';
  readonly path: string;
}

/** Every `location` in nginx.conf, in the order nginx reads them. */
export function locationsOf(nginxConf: string): Location[] {
  return nginxConf.split('\n').flatMap((line) => {
    const [keyword, ...rest] = line.trim().split(' ');
    if (keyword !== 'location' || rest.at(-1) !== '{') {
      return [];
    }
    const [path, modifier = ''] = rest.slice(0, -1).toReversed();
    return [{ modifier: modifier as Location['modifier'], path }];
  });
}

/** The directives of the location that opens with `opening`, one per line, as nginx.conf has them. */
export function directivesOf(nginxConf: string, opening: string): string[] {
  const start = nginxConf.indexOf(`${opening} {`);
  if (start < 0) {
    throw new Error(`nginx.conf has no "${opening}" location`);
  }
  const end = nginxConf.indexOf('\n    }', start);
  return nginxConf
    .slice(nginxConf.indexOf('\n', start) + 1, end)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/**
 * Where nginx would send `path` before any location this script adds: a location of nginx.conf
 * that answers it ahead of a regular expression at the end of the server block, or null. Those are
 * an exact match, a `^~` prefix, and every regular expression, since nginx takes the first that
 * matches in the order they are written.
 */
export function claimedBy(locations: readonly Location[], path: string): Location | null {
  return (
    locations.find(({ modifier, path: location }) => {
      switch (modifier) {
        case '=':
          return path === location;
        case '^~':
          return path.startsWith(location);
        case '~':
          return new RegExp(location).test(path);
        case '~*':
          return new RegExp(location, 'i').test(path);
        default:
          return false;
      }
    }) ?? null
  );
}

/**
 * Whether nginx.conf answers `location` with a redirect and nothing else: an old address it sends
 * on before either app sees it (`= /refunds`). Such an address is no page, so a route of React's
 * may have it: nginx answers a page load with the redirect, as it did while the route was
 * Angular's, and React's route carries the same redirect for a link followed inside the app.
 */
export function onlyRedirects(nginxConf: string, location: Location): boolean {
  if (location.modifier !== '=') {
    return false;
  }
  const directives = directivesOf(nginxConf, `location = ${location.path}`);
  return directives.length === 1 && /^return 30[1278] \S+;$/.test(directives[0] ?? '');
}

/**
 * The file of React's build that serves `route`: its own prerendered page if React Router wrote one
 * (`<route>/index.html`, react-router.config.ts's `prerender`), else the SPA page every other route
 * shares. React Router names that `__spa-fallback.html` when `/` is prerendered, as it is, and
 * `index.html` otherwise.
 */
export function pageOf(route: string, html: Readonly<Record<string, string>>): string {
  const prerendered = route === '/' ? 'index.html' : `${route.slice(1)}/index.html`;
  if (!route.includes(':') && prerendered in html) {
    return `/${prerendered}`;
  }
  for (const fallback of ['__spa-fallback.html', 'index.html']) {
    if (fallback in html) {
      return `/${fallback}`;
    }
  }
  throw new Error(`React's build has no page for ${route}: no prerendered page and no SPA page`);
}

/** An address of the route for checking who answers it: each `:param` filled in. */
function sampleOf(route: string): string {
  return route.replace(/:[^/]+/g, 'x');
}

/**
 * The scripts React Router writes into its HTML (the router's context, the import of its modules,
 * the data of a prerendered page), each as the CSP source that allows exactly that script. A
 * policy without `'unsafe-inline'` runs an inline script only if it names its hash. Refuses what
 * no hash can allow: an inline event handler or a `javascript:` address.
 */
export function inlineScriptHashes(html: string, file = 'the HTML'): string[] {
  const hashes: string[] = [];
  let rest = '';
  let at = 0;
  for (;;) {
    const open = html.indexOf('<script', at);
    if (open < 0) {
      rest += html.slice(at);
      break;
    }
    const body = html.indexOf('>', open) + 1;
    const close = html.indexOf('</script>', body);
    if (body === 0 || close < 0) {
      throw new Error(`${file} has a <script> that never ends`);
    }
    if (!/\ssrc=/i.test(html.slice(open, body))) {
      const script = html.slice(body, close);
      hashes.push(`'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`);
    }
    rest += html.slice(at, open);
    at = close + '</script>'.length;
  }
  // React writes every attribute as name="value", with no space around the =.
  for (const tag of rest.split('<').map((piece) => piece.slice(0, piece.indexOf('>') + 1))) {
    if (/\son[a-z]+=/i.test(tag)) {
      throw new Error(`${file} has an inline event handler, which the CSP cannot allow: ${tag}`);
    }
    if (/(?:href|src|action)=["']?javascript:/i.test(tag)) {
      throw new Error(`${file} has a javascript: address, which the CSP cannot allow: ${tag}`);
    }
  }
  return hashes;
}

/** Every HTML file of React's client build, by its path under the build. */
export function htmlFilesOf(clientDir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const file of readdirSync(clientDir, { recursive: true, encoding: 'utf8' })) {
    if (file.endsWith('.html')) {
      files[file.replaceAll('\\', '/')] = readFileSync(join(clientDir, file), 'utf8');
    }
  }
  if (Object.keys(files).length === 0) {
    throw new Error(`${clientDir} has no HTML: build React first (npm run build)`);
  }
  return files;
}

/** nginx.conf's `$csp`, with the scripts of React's pages added to its `script-src`. */
export function reactPolicy(nginxConf: string, hashes: readonly string[]): string {
  const policy = nginxConf
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('set $csp "') && line.endsWith('";'))
    ?.slice('set $csp "'.length, -'";'.length);
  if (policy === undefined) {
    throw new Error('nginx.conf sets no $csp');
  }
  const scriptSrc = /(^|;\s*)script-src 'self'/.exec(policy);
  if (!scriptSrc) {
    throw new Error("nginx.conf's $csp has no script-src 'self' to add React's scripts to");
  }
  const at = scriptSrc.index + scriptSrc[0].length;
  const sources = [...new Set(hashes)].toSorted((a, b) => a.localeCompare(b));
  return policy.slice(0, at) + sources.map((source) => ` ${source}`).join('') + policy.slice(at);
}

/** The location React's not-found page is served from, which other locations hand a URL to. */
const NOT_FOUND_LOCATION = '@react_not_found';

/**
 * nginx.conf with every address nobody claims handed to React: `location /` still answers with a
 * file of public/ (robots.txt, sitemap.xml), and no document of Angular's build is served any
 * more, by its own name (`/index.csr.html`) or as the fallback.
 */
function withReactsNotFound(nginxConf: string): string {
  const fallback = 'try_files $uri $uri/index.html /index.csr.html;';
  if (!directivesOf(nginxConf, 'location /').includes(fallback)) {
    throw new Error(`nginx.conf's location / does not end in "${fallback}"`);
  }
  const documents = String.raw`location ~ \.html$ {`;
  if (!nginxConf.includes(documents)) {
    throw new Error(`nginx.conf has no "${documents}"`);
  }
  return nginxConf
    .replace(fallback, () => `try_files $uri ${NOT_FOUND_LOCATION};`)
    .replace(
      documents,
      () =>
        `${documents}\n        # No document is served by its file's name: the first of these never exists.` +
        `\n        try_files /.none ${NOT_FOUND_LOCATION};`,
    );
}

export function renderNginxConf(
  nginxConf: string,
  routes: readonly string[],
  html: Readonly<Record<string, string>>,
  owners: Readonly<Record<string, string>> = ROUTE_OWNERS,
): string {
  const markers = nginxConf.split('\n').filter((line) => line.trim() === MARKER);
  if (markers.length !== 1) {
    throw new Error(
      `nginx.conf must have one "${MARKER}" line, where React's routes go; it has ${markers.length}`,
    );
  }
  // The not-found page is `location /` itself, every URL no route claims: React's only with every
  // route, or a page of Angular's would be answered by React.
  const notFoundIsReacts = owners[NOT_FOUND_ROUTE] === 'react';
  const angulars = Object.keys(owners).filter((route) => owners[route] === 'angular');
  if (notFoundIsReacts && angulars.length > 0) {
    throw new Error(
      `React cannot own the not-found page while Angular serves ${angulars.join(', ')}: ` +
        `give "${NOT_FOUND_ROUTE}" back to Angular too`,
    );
  }

  const locations = locationsOf(nginxConf);
  for (const route of routes) {
    for (const path of [sampleOf(route), `${sampleOf(route)}/`]) {
      const claimant = claimedBy(locations, path);
      if (claimant && !onlyRedirects(nginxConf, claimant)) {
        throw new Error(
          `nginx.conf's "location ${claimant.modifier} ${claimant.path}" answers ${path} ahead of ` +
            `React's ${route}: move that location, or keep ${route} Angular's`,
        );
      }
    }
  }

  const page = directivesOf(nginxConf, 'location /');
  const headers = page.filter((line) => line.startsWith('add_header '));
  if (!headers.some((line) => line === 'add_header Content-Security-Policy $csp always;')) {
    throw new Error("nginx.conf's location / does not send $csp");
  }
  const hashes = Object.entries(html).flatMap(([file, content]) =>
    inlineScriptHashes(content, file),
  );
  const indent = '    ';
  const block = (opening: string, lines: readonly string[]) => [
    `${indent}location ${opening} {`,
    ...lines.map((line) => `${indent}${indent}${line}`),
    `${indent}}`,
  ];

  const pageDirectives = (file: string) => [
    `root ${REACT_ROOT};`,
    ...headers.map((line) => line.replace('$csp', '$react_csp')),
    // A POST gets the page, as on Angular's pages, but not through `$uri`: try_files sets it to
    // the file served, and a redirect to /index.html lands in the .html location, Angular's.
    // The page's own address comes back here, as a GET.
    'set $react_page $uri;',
    'error_page 405 =200 $react_page;',
    `try_files ${file} =404;`,
  ];

  const rendered = [
    `${indent}# React's routes, rendered from route-owners.json by scripts/render-nginx-routes.ts when`,
    `${indent}# the image is built. Each serves its own prerendered page, or else React's SPA page, with`,
    `${indent}# the headers of location / and a CSP that also allows exactly the inline scripts of React's`,
    `${indent}# pages.`,
    `${indent}# Regular expressions at the end of the server block: every location above still answers`,
    `${indent}# what it answered before, and the script refuses a route one of them would take.`,
    `${indent}set $react_csp "${reactPolicy(nginxConf, hashes)}";`,
    ...(routes.length === 0 ? [`${indent}# None yet: every page is Angular's.`] : []),
    ...routes.flatMap((route) =>
      block(`~ ${routePattern(route)}`, pageDirectives(pageOf(route, html))),
    ),
    ...(notFoundIsReacts
      ? [
          `${indent}# Every other address that is no file of public/: React's not-found page.`,
          ...block(NOT_FOUND_LOCATION, pageDirectives(pageOf('/:any', html))),
        ]
      : []),
  ];
  return (notFoundIsReacts ? withReactsNotFound(nginxConf) : nginxConf)
    .split('\n')
    .flatMap((line) => (line.trim() === MARKER ? rendered : [line]))
    .join('\n');
}

if (import.meta.main) {
  const [nginxConf, clientDir, out] = process.argv.slice(2);
  if (!nginxConf || !clientDir || !out) {
    throw new Error(
      'Usage: node scripts/render-nginx-routes.ts <nginx.conf> <react-client-build> <out-file>',
    );
  }
  writeFileSync(
    out,
    renderNginxConf(readFileSync(nginxConf, 'utf8'), REACT_ROUTES, htmlFilesOf(clientDir)),
  );
}
