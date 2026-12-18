/**
 * Fails when a React page loads more before it shows than an Angular page did (docs/REACT-
 * MIGRATION.md): Angular's initial total before the move is the ceiling, so moving a page to React
 * can never make it heavier to open. A React page counts the scripts and styles its HTML loads and
 * the modules of the heaviest route it can open on, its parents' included; Angular's, counted the
 * same way from its index.csr.html, is printed beside it. Bytes as written to disk, as `ng build`
 * reports its initial total.
 *
 *   node scripts/check-react-budget.ts [angular-browser-build] [react-client-build]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** A route as React Router's build manifest (`window.__reactRouterManifest`) describes it. */
interface ManifestRoute {
  readonly parentId?: string;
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

/** Angular's initial total: what its index.csr.html loads before the app starts. */
export function angularInitial(browserDir: string): number {
  return sizeOf(browserDir, filesOf(readFileSync(join(browserDir, 'index.csr.html'), 'utf8')));
}

/** Each React page's initial total, by the HTML file that serves it. */
export function reactInitial(clientDir: string): Record<string, number> {
  const pages: Record<string, number> = {};
  for (const file of readdirSync(clientDir, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.html')) {
      continue;
    }
    const own = new Set(filesOf(readFileSync(join(clientDir, file), 'utf8')));
    const manifestFile = [...own].find((address) => address.includes('/manifest-'));
    if (!manifestFile) {
      throw new Error(`${file} loads no React Router manifest`);
    }
    const manifest = JSON.parse(
      readFileSync(join(clientDir, manifestFile), 'utf8')
        .replace(/^window\.__reactRouterManifest=/, '')
        .replace(/;\s*$/, ''),
    ) as { routes: Record<string, ManifestRoute> };
    // The SPA page opens on whichever route the address names: count the heaviest.
    // A page prerendered for a route loads that route's module and opens on that route alone;
    // the SPA page loads only the root's and can open on any.
    const prerenderedFor = Object.keys(manifest.routes).filter(
      (id) => id !== 'root' && own.has(fileOf(manifest.routes[id].module)),
    );
    const opensOn = prerenderedFor.length > 0 ? prerenderedFor : Object.keys(manifest.routes);
    const heaviest = Math.max(
      0,
      ...opensOn.map((id) =>
        sizeOf(
          clientDir,
          [...routeFiles(manifest.routes, id)].filter((address) => !own.has(address)),
        ),
      ),
    );
    pages[file.replaceAll('\\', '/')] = sizeOf(clientDir, own) + heaviest;
  }
  if (Object.keys(pages).length === 0) {
    throw new Error(`${clientDir} has no page: build React first (npm run build)`);
  }
  return pages;
}

if (import.meta.main) {
  const [angularDir = 'dist/fantasy-web/browser', reactDir = 'dist/react/client'] =
    process.argv.slice(2);
  console.log(`The ceiling, Angular's initial total before the move: ${kB(CEILING)}`);
  console.log(`Angular's initial total in this build: ${kB(angularInitial(angularDir))}`);
  const over = Object.entries(reactInitial(reactDir)).filter(([page, size]) => {
    console.log(`${size > CEILING ? 'OVER' : 'ok  '} ${page}: ${kB(size)}`);
    return size > CEILING;
  });
  if (over.length > 0) {
    console.error(`${over.length} React page(s) load more than Angular's before showing anything.`);
    process.exitCode = 1;
  }
}
