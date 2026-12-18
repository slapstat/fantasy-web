import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { angularInitial, filesOf, reactInitial, routeFiles } from './check-react-budget';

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

describe('reactInitial', () => {
  it('counts what the page loads and the heaviest route it can open on, each file once', () => {
    file(
      'index.html',
      '<link rel="modulepreload" href="/react-assets/entry.js"><script type="module">' +
        'import "/react-assets/manifest-1.js"; import "/react-assets/root.js";</script>',
    );
    const routes = manifest({
      root: { module: '/react-assets/root.js' },
      light: { parentId: 'root', module: '/react-assets/light.js' },
      heavy: { parentId: 'root', module: '/react-assets/heavy.js', css: ['/react-assets/h.css'] },
    });
    file('react-assets/manifest-1.js', routes);
    file('react-assets/entry.js', 100);
    file('react-assets/root.js', 10);
    file('react-assets/light.js', 5);
    file('react-assets/heavy.js', 40);
    file('react-assets/h.css', 2);

    expect(reactInitial(build)).toEqual({ 'index.html': routes.length + 100 + 10 + 40 + 2 });
  });

  // A prerendered page is served for its own address only, and loads that route's modules itself.
  it('counts what a prerendered page loads, and no other route', () => {
    file(
      'privacy/index.html',
      '<script>window.__reactRouterContext = {"ssr":false,"isSpaMode":false};</script>' +
        '<script type="module">import "/react-assets/manifest-1.js"; ' +
        'import "/react-assets/root.js"; import "/react-assets/light.js";</script>',
    );
    const routes = manifest({
      root: { module: '/react-assets/root.js' },
      light: { parentId: 'root', module: '/react-assets/light.js' },
      heavy: { parentId: 'root', module: '/react-assets/heavy.js' },
    });
    file('react-assets/manifest-1.js', routes);
    file('react-assets/root.js', 10);
    file('react-assets/light.js', 5);
    file('react-assets/heavy.js', 40);

    expect(reactInitial(build)).toEqual({ 'privacy/index.html': routes.length + 10 + 5 });
  });

  it('refuses a page that loads no React Router manifest, and a build with no page', () => {
    expect(() => reactInitial(build)).toThrow('has no page');

    file('index.html', '<script src="/react-assets/entry.js"></script>');
    file('react-assets/entry.js', 1);
    expect(() => reactInitial(build)).toThrow('index.html loads no React Router manifest');
  });
});
