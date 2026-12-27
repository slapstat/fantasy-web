import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ANGULAR_ROUTE_CHUNKS,
  CEILING,
  CEILING_GZIPPED,
  angularInitial,
  budgetOf,
  filesOf,
  manifestSizes,
  manifestWeight,
  reactPages,
  routeFiles,
  routePath,
} from './check-react-budget';

let build: string;

/** Writes a file of the build, `bytes` long when it is not given its content. */
function file(address: string, content: string | number) {
  const path = join(build, address);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === 'number' ? 'x'.repeat(content) : content);
}

const manifest = (routes: object) =>
  `window.__reactRouterManifest=${JSON.stringify({ entry: {}, routes })};`;

beforeEach(() => {
  build = mkdtempSync(join(tmpdir(), 'budget-'));
});

afterEach(() => {
  rmSync(build, { recursive: true, force: true });
});

describe('filesOf', () => {
  it("lists the scripts, module preloads and stylesheets Angular's shell loads, and nothing else", () => {
    const html =
      '<link rel="preconnect" href="https://fonts.gstatic.com"><link rel="icon" href="/favicon.ico">' +
      '<link rel="stylesheet" href="styles-C.css"><link rel="modulepreload" href="chunk-B.js">' +
      '<script src="main-A.js" type="module"></script><img src="/logo.png">';

    expect(filesOf(html)).toEqual(['styles-C.css', 'chunk-B.js', 'main-A.js']);
  });

  it("adds the scripts React Router's inline module script imports, and no other string", () => {
    const html =
      '<script>window.__reactRouterContext = {"url":"/","basename":"/"};</script>' +
      '<script type="module">import "/react-assets/manifest-1.js";\n' +
      'import * as route0 from "/react-assets/root-2.js";</script>';

    expect(filesOf(html)).toEqual(['/react-assets/manifest-1.js', '/react-assets/root-2.js']);
  });

  // React Router marks a stylesheet a lazily loaded module also loads with a trailing #.
  it('reads a stylesheet React Router marks with a # as the file it is', () => {
    const html = '<link rel="stylesheet" href="/react-assets/icon-1.css#"/>';

    expect(filesOf(html)).toEqual(['/react-assets/icon-1.css']);
  });
});

describe('routeFiles', () => {
  it("collects a route's own modules and every one of the routes above it", () => {
    const routes = {
      root: { module: '/root.js', imports: ['/shared.js'], css: ['/root.css', '/icon.css#'] },
      'routes/drafts': { parentId: 'root', module: '/drafts.js', clientLoaderModule: '/load.js' },
      'routes/other': { parentId: 'root', module: '/other.js' },
    };

    expect([...routeFiles(routes, 'routes/drafts')].sort((a, b) => a.localeCompare(b))).toEqual([
      '/drafts.js',
      '/icon.css',
      '/load.js',
      '/root.css',
      '/root.js',
      '/shared.js',
    ]);
  });
});

describe('angularInitial', () => {
  it("adds up what Angular's index.csr.html loads", () => {
    file(
      'index.csr.html',
      '<link rel="stylesheet" href="styles.css"><script src="main.js"></script>',
    );
    file('styles.css', 30);
    file('main.js', 70);
    file('chunk-lazy.js', 500);

    expect(angularInitial(build)).toBe(100);
  });
});

describe('routePath', () => {
  const routes = {
    root: { module: '/root.js' },
    shell: { parentId: 'root', module: '/shell.js' },
    callback: { parentId: 'shell', path: 'auth/google/callback', module: '/callback.js' },
    draft: { parentId: 'shell', path: 'drafts/:id', module: '/draft.js' },
    rest: { parentId: 'root', path: '*', module: '/rest.js' },
  };

  it('writes the paths of the routes above a route before its own, a layout adding none', () => {
    expect(routePath(routes, 'callback')).toBe('/auth/google/callback');
    expect(routePath(routes, 'draft')).toBe('/drafts/:id');
    expect(routePath(routes, 'rest')).toBe('/*');
    expect(routePath(routes, 'root')).toBe('/');
  });
});

describe('budgetOf', () => {
  it("allows a route what Angular's page for it loaded, its lazy chunks beyond the ceiling", () => {
    expect(budgetOf('/admin')).toBe(CEILING + 33_210);
    expect(budgetOf('/drafts/:id')).toBe(CEILING + 287_670);
  });

  // A redirect such as /refunds had no page of Angular's, nor has the catch-all leaving for it.
  it('holds a route Angular had no page for to the ceiling alone', () => {
    expect(budgetOf('/refunds')).toBe(CEILING);
    expect(budgetOf('/*')).toBe(CEILING);
  });

  it('takes each figure from the Baselines table of docs/REACT-MIGRATION.md, and every one', () => {
    const doc = readFileSync(join(__dirname, '..', 'docs', 'REACT-MIGRATION.md'), 'utf8');
    const table = doc.slice(doc.indexOf('| Route | Angular component | Lazy kB |'));
    const rows = table.slice(0, table.indexOf('\n\n')).split('\n').slice(2);
    // A row's address as React Router writes it; the new landing is off in the default build.
    const pathsOf: Record<string, readonly string[]> = {
      '/draft/new/…': ['/draft/new/preset/:preset', '/draft/new/board/:board'],
      '**': [],
    };
    const documented: Record<string, number> = {};
    for (const row of rows.filter((line) => !line.includes('NEW_LANDING_ENABLED'))) {
      const [route, , kB] = row.split('|').slice(1, -1);
      for (const [, address] of route.matchAll(/`([^`]+)`/g)) {
        for (const path of pathsOf[address] ?? [address]) {
          documented[path] = Math.round(Number(kB.trim()) * 1000);
        }
      }
    }

    expect(Object.keys(documented).length).toBeGreaterThan(25);
    expect(ANGULAR_ROUTE_CHUNKS).toEqual(documented);
  });
});

describe('reactPages', () => {
  const spaPage =
    '<link rel="modulepreload" href="/react-assets/entry.js"><script type="module">' +
    'import "/react-assets/manifest-1.js"; import "/react-assets/root.js";</script>';

  it("counts the SPA page on each route it opens on, against Angular's page for that route", () => {
    file('index.html', spaPage);
    const routes = manifest({
      root: { module: '/react-assets/root.js' },
      admin: { parentId: 'root', path: 'admin', module: '/react-assets/admin.js' },
      refunds: { parentId: 'root', path: 'refunds', module: '/react-assets/refunds.js' },
    });
    file('react-assets/manifest-1.js', routes);
    file('react-assets/entry.js', 100);
    file('react-assets/root.js', 10);
    file('react-assets/admin.js', 40);
    file('react-assets/refunds.js', 5);

    const own = manifestWeight(routes) + 100 + 10;
    expect(reactPages(build)).toEqual([
      { page: 'index.html', route: '/admin', bytes: own + 40, budget: CEILING + 33_210 },
      { page: 'index.html', route: '/refunds', bytes: own + 5, budget: CEILING },
    ]);
  });

  it('counts a layout with each route under it, and each file once', () => {
    file('index.html', spaPage);
    const routes = manifest({
      root: { module: '/react-assets/root.js' },
      shell: { parentId: 'root', module: '/react-assets/shell.js', css: ['/react-assets/s.css'] },
      login: {
        parentId: 'shell',
        path: 'login',
        module: '/react-assets/login.js',
        imports: ['/react-assets/root.js', '/react-assets/form.js'],
        css: ['/react-assets/s.css#'],
      },
    });
    file('react-assets/manifest-1.js', routes);
    file('react-assets/entry.js', 100);
    file('react-assets/root.js', 10);
    file('react-assets/shell.js', 20);
    file('react-assets/s.css', 3);
    file('react-assets/login.js', 7);
    file('react-assets/form.js', 4);

    expect(reactPages(build)).toEqual([
      {
        page: 'index.html',
        route: '/login',
        bytes: manifestWeight(routes) + 100 + 10 + 20 + 3 + 7 + 4,
        budget: CEILING + 82_560,
      },
    ]);
  });

  // write-link-previews.mjs copies the SPA page to a folder of the page's name, with its own tags.
  it('counts a copy of the SPA page with a link preview on the route its folder names alone', () => {
    file('__spa-fallback.html', spaPage);
    file('rankings/index.html', spaPage);
    file(
      'react-assets/manifest-1.js',
      manifest({
        root: { module: '/react-assets/root.js' },
        rankings: { parentId: 'root', path: 'rankings', module: '/react-assets/rankings.js' },
        admin: { parentId: 'root', path: 'admin', module: '/react-assets/admin.js' },
      }),
    );
    for (const name of ['entry', 'root', 'rankings', 'admin']) {
      file(`react-assets/${name}.js`, 10);
    }

    expect(
      reactPages(build)
        .filter(({ page }) => page === 'rankings/index.html')
        .map(({ route }) => route),
    ).toEqual(['/rankings']);
  });

  // `/privacy/index.html` is served for `/privacy` alone, and the SPA page never for /privacy.
  it('counts a page prerendered for a route with that route alone, and the SPA page without it', () => {
    file('index.html', spaPage);
    file(
      'privacy/index.html',
      '<script type="module">import "/react-assets/manifest-1.js"; ' +
        'import "/react-assets/root.js"; import "/react-assets/privacy.js";</script>',
    );
    const routes = manifest({
      root: { module: '/react-assets/root.js' },
      privacy: {
        parentId: 'root',
        path: 'privacy',
        module: '/react-assets/privacy.js',
        css: ['/react-assets/p.css'],
      },
      admin: { parentId: 'root', path: 'admin', module: '/react-assets/admin.js' },
    });
    file('react-assets/manifest-1.js', routes);
    file('react-assets/entry.js', 100);
    file('react-assets/root.js', 10);
    file('react-assets/privacy.js', 5);
    file('react-assets/p.css', 1);
    file('react-assets/admin.js', 40);

    expect(reactPages(build)).toEqual([
      {
        page: 'index.html',
        route: '/admin',
        bytes: manifestWeight(routes) + 100 + 10 + 40,
        budget: CEILING + 33_210,
      },
      {
        page: 'privacy/index.html',
        route: '/privacy',
        bytes: manifestWeight(routes) + 10 + 5 + 1,
        budget: CEILING + 9_840,
      },
    ]);
  });

  it('counts the manifest by its weight, every other file by its bytes on disk', () => {
    file('index.html', spaPage);
    const shared = Array.from({ length: 20 }, (_, i) => `/react-assets/chunk-${i}-a1B2c3D4.js`);
    const pages = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [
        `page-${i}`,
        { parentId: 'root', path: `page-${i}`, module: '/react-assets/root.js', imports: shared },
      ]),
    );
    const routes = manifest({ root: { module: '/react-assets/root.js' }, ...pages });
    file('react-assets/manifest-1.js', routes);
    file('react-assets/entry.js', 100);
    file('react-assets/root.js', 10);
    for (const chunk of shared) file(chunk.slice(1), 1);

    const [page] = reactPages(build);
    expect(page.bytes).toBe(manifestWeight(routes) + 100 + 10 + 20);
    expect(manifestWeight(routes)).toBeLessThan(routes.length / 2);
  });

  it('refuses a page that loads no React Router manifest, and a build with no page', () => {
    expect(() => reactPages(build)).toThrow('has no page');

    file('index.html', '<script src="/react-assets/entry.js"></script>');
    file('react-assets/entry.js', 1);
    expect(() => reactPages(build)).toThrow('index.html loads no React Router manifest');
  });
});

describe('manifestWeight', () => {
  // Every route lists the same chunk addresses, so the manifest compresses far better than code.
  it('counts a manifest that repeats itself route after route for a fraction of its bytes', () => {
    const imports = Array.from({ length: 25 }, (_, i) => `/react-assets/chunk-${i}-Xy9Zq1Wv.js`);
    const routes = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [`routes/r${i}`, { path: `r${i}`, imports }]),
    );
    const content = manifest(routes);

    expect(manifestWeight(content)).toBeLessThan(content.length / 3);
  });

  // No discount by decree: a byte that downloads weighs what a byte of Angular's code did.
  it('counts a manifest that would not compress for more than its bytes', () => {
    const content = Buffer.concat(
      Array.from({ length: 160 }, (_, i) => createHash('sha256').update(String(i)).digest()),
    );

    expect(gzipSync(content).length).toBeGreaterThanOrEqual(content.length);
    expect(manifestWeight(content)).toBeGreaterThan(3 * content.length);
  });

  it('scales by the ceiling against the same files gzipped, as the Baselines give them', () => {
    const doc = readFileSync(join(__dirname, '..', 'docs', 'REACT-MIGRATION.md'), 'utf8').replace(
      /\s+/g,
      ' ',
    );
    const kB = (bytes: number) => `**${(bytes / 1000).toFixed(2)} kB**`;

    expect(doc).toContain(`initial total ${kB(CEILING)} raw, ${kB(CEILING_GZIPPED)} gzipped`);
  });
});

describe('manifestSizes', () => {
  it('gives the sizes of the manifest the pages load, once', () => {
    file('index.html', '<script type="module">import "/react-assets/manifest-1.js";</script>');
    file(
      'terms/index.html',
      '<script type="module">import "/react-assets/manifest-1.js";</script>',
    );
    file('react-assets/manifest-1.js', 1234);

    const content = 'x'.repeat(1234);
    expect(manifestSizes(build)).toEqual({
      '/react-assets/manifest-1.js': {
        bytes: 1234,
        gzipped: gzipSync(content).length,
        counted: manifestWeight(content),
      },
    });
  });
});
