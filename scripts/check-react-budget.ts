/**
 * Fails when a React page loads more before it shows than Angular's page for the same route did
 * (docs/REACT-MIGRATION.md): Angular's initial total before the move, plus the lazy chunks that
 * route loaded on top of it, so moving a page to React can never make it heavier to open. A React
 * page counts the scripts and styles its HTML loads and the modules of the route it opens on, its
 * parents' included; the SPA page, which opens on any route without a page of its own, is counted
 * once per route. A route Angular had no page for (a redirect, the catch-all) is held to the
 * initial total alone. Angular's initial total in this build, counted the same way from its
 * index.csr.html, is printed beside it, and so is React Router's manifest, which every React page
 * loads and which grows with each route that moves. Bytes as written to disk, as `ng build`
 * reports its initial total, except the manifest's: it is data, not code, and counts as much as
 * code that downloads in as many bytes (`manifestWeight`).
 *
 *   node scripts/check-react-budget.ts [angular-browser-build] [react-client-build]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** A route as React Router's build manifest (`window.__reactRouterManifest`) describes it. */
interface ManifestRoute {
  readonly parentId?: string;
  readonly path?: string;
  readonly module: string;
  readonly imports?: readonly string[];
  readonly css?: readonly string[];
  readonly clientLoaderModule?: string;
  readonly clientActionModule?: string;
  readonly clientMiddlewareModule?: string;
  readonly hydrateFallbackModule?: string;
}

/** An attribute of a tag, as builds write them: name="value". */
function attributeOf(tag: string, name: string): string | null {
  const at = tag.indexOf(` ${name}="`);
  if (at < 0) {
    return null;
  }
  const start = at + name.length + 3;
  return tag.slice(start, tag.indexOf('"', start));
}

/**
 * The file an address names. React Router writes a stylesheet that a lazily loaded module also
 * loads with a `#` at the end (`icon-1.css#`), so the browser and Vite's preloader take it for
 * two addresses and neither loads it twice; it is still the one file.
 */
function fileOf(address: string): string {
  return address.split(/[?#]/)[0];
}

/** The address a tag loads before the page shows: a script, a module preload or a stylesheet. */
function loadedBy(tag: string): string | null {
  if (tag.startsWith('script')) {
    return attributeOf(tag, 'src');
  }
  const rel = attributeOf(tag, 'rel');
  return tag.startsWith('link') && (rel === 'modulepreload' || rel === 'stylesheet')
    ? attributeOf(tag, 'href')
    : null;
}

/**
 * The scripts and styles a page's HTML loads before it shows anything, as addresses: its
 * `<script src>`s, module preloads and stylesheets, and every script its inline scripts name
 * (React Router imports its manifest and modules from one).
 */
export function filesOf(html: string): string[] {
  const files = new Set<string>();
  for (const piece of html.split('<').slice(1)) {
    const tag = piece.slice(0, piece.indexOf('>'));
    const address = loadedBy(tag);
    if (address !== null) {
      files.add(fileOf(address));
    }
    if (tag.startsWith('script') && address === null) {
      const body = piece.slice(piece.indexOf('>') + 1);
      body
        .split('"')
        .filter((quoted) => quoted.startsWith('/') && quoted.endsWith('.js'))
        .forEach((quoted) => files.add(quoted));
    }
  }
  return [...files].filter((address) => address.endsWith('.js') || address.endsWith('.css'));
}

/** A route's own files and those of every route above it, the root's included. */
export function routeFiles(
  routes: Readonly<Record<string, ManifestRoute>>,
  id: string,
): Set<string> {
  const files = new Set<string>();
  for (let route = routes[id]; route; route = routes[route.parentId ?? '']) {
    const {
      module,
      imports = [],
      css = [],
      clientLoaderModule,
      clientActionModule,
      clientMiddlewareModule,
      hydrateFallbackModule,
    } = route;
    for (const file of [
      module,
      ...imports,
      ...css,
      clientLoaderModule,
      clientActionModule,
      clientMiddlewareModule,
      hydrateFallbackModule,
    ]) {
      if (file) {
        files.add(fileOf(file));
      }
    }
  }
  return files;
}

const sizeOf = (dir: string, addresses: Iterable<string>) =>
  [...addresses].reduce((total, address) => total + statSync(join(dir, address)).size, 0);

const kB = (bytes: number) => `${(bytes / 1000).toFixed(2)} kB`;

/**
 * The ceiling: Angular's initial total on master before the move began (1706d0f, 2026-12-18),
 * 503.09 kB raw. Fixed, not read from the build: Angular's own total grows with what the two apps
 * share, and that must not make room for React.
 */
export const CEILING = 503_093;

/**
 * The same nine files gzipped one by one, as the proxy in front of nginx compresses them:
 * 149.60 kB, so 3.36 bytes of Angular's code on disk download as one. Fixed, as the ceiling is.
 */
export const CEILING_GZIPPED = 149_602;

/**
 * What React Router's manifest counts for (docs/REACT-MIGRATION.md, Baselines): its gzipped size
 * scaled to the code that downloads in as many bytes, CEILING bytes for every CEILING_GZIPPED.
 * Every other file counts its bytes on disk, which stand for two costs code has before a page
 * shows: the download, and the parse and compile. The manifest is one object literal, with no
 * function to compile, and the same chunk addresses written once per route, so it gzips about
 * 10 to 1 where code gzips about 3.4 to 1: on disk it counted three times what it costs to
 * download. Counted this way, every byte it downloads still weighs as code's does.
 */
export function manifestWeight(manifest: Buffer | string): number {
  return Math.round((gzipSync(manifest).length * CEILING) / CEILING_GZIPPED);
}

/**
 * What each route of Angular's loaded beyond its initial total before the page showed, measured
 * with the ceiling (docs/REACT-MIGRATION.md, Baselines; the spec holds the two to each other).
 * Keyed by React Router's path for the route. `/` is the classic landing, the default build's.
 */
export const ANGULAR_ROUTE_CHUNKS: Readonly<Record<string, number>> = {
  '/': 204_740,
  '/home': 79_930,
  '/draft': 53_350,
  '/draft/new/preset/:preset': 287_670,
  '/draft/new/board/:board': 287_670,
  '/drafts/:id': 287_670,
  '/team-power-rankings': 101_310,
  '/draft-analysis': 34_850,
  '/projections': 66_080,
  '/projections/new': 238_690,
  '/projections/:id': 275_600,
  '/s/:token': 145_130,
  '/whos-hot': 171_250,
  '/streamer-planner': 238_840,
  '/player-scout': 206_990,
  '/role-changes': 30_590,
  '/start-bench': 103_400,
  '/admin': 33_210,
  '/privacy': 9_840,
  '/terms': 7_410,
  '/premium': 18_980,
  '/feedback': 71_140,
  '/profile': 24_820,
  '/login': 82_560,
  '/register': 82_910,
  '/auth/google/callback': 5_650,
  '/forgot-password': 68_180,
  '/reset-password': 72_740,
  '/verify-email': 6_100,
};

/** What a React page opened on a route may load: what Angular's page for it loaded. */
export function budgetOf(path: string): number {
  return CEILING + (ANGULAR_ROUTE_CHUNKS[path] ?? 0);
}

/** A route's address pattern: its own path after those of the routes above it. */
export function routePath(routes: Readonly<Record<string, ManifestRoute>>, id: string): string {
  const segments: string[] = [];
  for (let route = routes[id]; route; route = routes[route.parentId ?? '']) {
    if (route.path) {
      segments.unshift(route.path);
    }
  }
  return `/${segments.join('/')}`;
}

/** Angular's initial total: what its index.csr.html loads before the app starts. */
export function angularInitial(browserDir: string): number {
  return sizeOf(browserDir, filesOf(readFileSync(join(browserDir, 'index.csr.html'), 'utf8')));
}

/** A React page opened on one route: what it loads before it shows, and what it may. */
export interface PageLoad {
  /** The HTML file that serves it, as `index.html` or `privacy/index.html`. */
  readonly page: string;
  /** The route it opens on, as React Router's path (`/admin`, `/drafts/:id`). */
  readonly route: string;
  readonly bytes: number;
  readonly budget: number;
}

function manifestAddressOf(file: string, own: ReadonlySet<string>): string {
  const address = [...own].find((loaded) => loaded.includes('/manifest-'));
  if (!address) {
    throw new Error(`${file} loads no React Router manifest`);
  }
  return address;
}

function manifestOf(clientDir: string, file: string, own: ReadonlySet<string>) {
  const address = manifestAddressOf(file, own);
  const manifest = JSON.parse(
    readFileSync(join(clientDir, address), 'utf8')
      .replace(/^window\.__reactRouterManifest=/, '')
      .replace(/;\s*$/, ''),
  ) as { routes: Record<string, ManifestRoute> };
  return manifest.routes;
}

function pagesOf(clientDir: string): string[] {
  const pages = readdirSync(clientDir, { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('.html'),
  );
  if (pages.length === 0) {
    throw new Error(`${clientDir} has no page: build React first (npm run build)`);
  }
  return pages;
}

/**
 * Each React page by the routes it opens on: a page prerendered for a route opens on that route
 * alone, the SPA page (which loads only the root's modules) on every route without a page of its
 * own, and a copy of the SPA page with a link preview of its own (write-link-previews.mjs) on the
 * route its folder names. Only a route no other route sits under is opened on; a layout route is counted with each
 * route under it.
 */
export function reactPages(clientDir: string): PageLoad[] {
  const pages = pagesOf(clientDir).map((file) => {
    const own = new Set(filesOf(readFileSync(join(clientDir, file), 'utf8')));
    const routes = manifestOf(clientDir, file, own);
    const parents = new Set(Object.values(routes).map((route) => route.parentId));
    const leaves = Object.keys(routes).filter((id) => !parents.has(id));
    const prerenderedFor = leaves.filter(
      (id) => id !== 'root' && own.has(fileOf(routes[id].module)),
    );
    const folder = `/${dirname(file).replaceAll('\\', '/')}`;
    const copyFor =
      prerenderedFor.length > 0 ? [] : leaves.filter((id) => routePath(routes, id) === folder);
    return { file, own, routes, leaves, prerenderedFor, copyFor };
  });
  const prerendered = new Set(pages.flatMap((page) => page.prerenderedFor));
  return pages.flatMap(({ file, own, routes, leaves, prerenderedFor, copyFor }) => {
    const named = [...prerenderedFor, ...copyFor];
    const opensOn = named.length > 0 ? named : leaves.filter((id) => !prerendered.has(id));
    const manifest = manifestAddressOf(file, own);
    const ownBytes =
      sizeOf(
        clientDir,
        [...own].filter((address) => address !== manifest),
      ) + manifestWeight(readFileSync(join(clientDir, manifest)));
    return opensOn.map((id) => {
      const route = routePath(routes, id);
      const beyond = [...routeFiles(routes, id)].filter((address) => !own.has(address));
      return {
        page: file.replaceAll('\\', '/'),
        route,
        bytes: ownBytes + sizeOf(clientDir, beyond),
        budget: budgetOf(route),
      };
    });
  });
}

/** A manifest's size on disk and gzipped, and what a page's count takes it for. */
export interface ManifestSize {
  readonly bytes: number;
  readonly gzipped: number;
  readonly counted: number;
}

/** React Router's manifests by address, each with its sizes: every React page loads one. */
export function manifestSizes(clientDir: string): Record<string, ManifestSize> {
  const sizes: Record<string, ManifestSize> = {};
  for (const file of pagesOf(clientDir)) {
    const own = new Set(filesOf(readFileSync(join(clientDir, file), 'utf8')));
    const address = manifestAddressOf(file, own);
    const content = readFileSync(join(clientDir, address));
    sizes[address] = {
      bytes: content.length,
      gzipped: gzipSync(content).length,
      counted: manifestWeight(content),
    };
  }
  return sizes;
}

if (import.meta.main) {
  const [angularDir = 'dist/fantasy-web/browser', reactDir = 'dist/react/client'] =
    process.argv.slice(2);
  console.log(`The ceiling, Angular's initial total before the move: ${kB(CEILING)}`);
  console.log(`Angular's initial total in this build: ${kB(angularInitial(angularDir))}`);
  for (const [address, { bytes, gzipped, counted }] of Object.entries(manifestSizes(reactDir))) {
    console.log(
      `React Router's manifest, which every React page loads: ${kB(bytes)}, ${kB(gzipped)} ` +
        `gzipped, counted as ${kB(counted)} (${address})`,
    );
  }
  const over = reactPages(reactDir).filter(({ page, route, bytes, budget }) => {
    const verdict = bytes > budget ? 'OVER' : 'ok  ';
    console.log(`${verdict} ${page} on ${route}: ${kB(bytes)} of ${kB(budget)}`);
    return bytes > budget;
  });
  if (over.length > 0) {
    console.error(
      `${over.length} React page(s) load more than Angular's page for the same route did.`,
    );
    process.exitCode = 1;
  }
}
