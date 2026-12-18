import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isReactRoute } from '../../src/app/shared/route-owners.ts';

/**
 * Serves a production build of the web the way `nginx.conf` routes it, for the parity and
 * characterization runs:
 *
 *   node e2e/web/serve-web.ts                          # dist/e2e-web/{browser,react} on :4200
 *   E2E_WEB_PORT=4311 E2E_WEB_DIR=dist/fantasy-web/browser E2E_REACT_DIR=dist/react/client \
 *     node e2e/web/serve-web.ts
 *
 * What it keeps from nginx: the three permanent redirects (`/pricing` and `/account` to
 * `/premium` with their query, `/refunds` to `/terms#refunds`), which answer before either app;
 * React's files under `/react-assets/`; a route `route-owners.json` gives React, its prerendered
 * `<path>/index.html` or else React's SPA page (render-nginx-routes.ts); and for every other
 * address Angular's build: a file at its own path, a prerendered page's `index.html` for its path
 * (`/premium` gets `premium/index.html`, `/` gets `index.html`), the unrendered shell
 * `index.csr.html` for the rest. A missing script or stylesheet is a 404, as nginx answers one,
 * which is what a stale tab's chunk request meets. Not kept: the headers, the crawler previews and
 * the analytics proxy, which no run reads.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const port = Number(process.env['E2E_WEB_PORT'] ?? 4200);
const buildDir = resolve(root, process.env['E2E_WEB_DIR'] ?? join('dist', 'e2e-web', 'browser'));
const reactDir = resolve(root, process.env['E2E_REACT_DIR'] ?? join('dist', 'e2e-web', 'react'));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
};

function fileAt(path: string, dir = buildDir): string | null {
  const target = normalize(join(dir, path));
  if (target !== dir && !target.startsWith(dir + sep)) {
    return null;
  }
  try {
    return statSync(target).isFile() ? target : null;
  } catch {
    return null;
  }
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://web.invalid');
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (path === '/pricing' || path === '/account') {
    response.writeHead(301, { Location: `/premium${url.search}` }).end();
    return;
  }
  if (path === '/refunds') {
    response.writeHead(301, { Location: '/terms#refunds' }).end();
    return;
  }
  let file: string | null;
  if (path.startsWith('/react-assets/')) {
    file = fileAt(path, reactDir);
  } else if (isReactRoute(path)) {
    // render-nginx-routes.ts: the route's prerendered page, else React's SPA page.
    file =
      fileAt(join(path, 'index.html'), reactDir) ??
      fileAt('__spa-fallback.html', reactDir) ??
      fileAt('index.html', reactDir);
    if (!file) {
      response.writeHead(500, { 'Content-Type': 'text/plain' }).end(`No build in ${reactDir}`);
      return;
    }
  } else {
    // nginx: `try_files $uri $uri/index.html /index.csr.html`.
    file = fileAt(path) ?? fileAt(join(path, 'index.html'));
  }
  if (!file) {
    // nginx: scripts and styles `=404`.
    if (/\.(?:js|css|woff2?|png|jpg|jpeg|gif|svg|ico)$/i.test(path)) {
      response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    file = fileAt('index.csr.html');
  }
  if (!file) {
    response.writeHead(500, { 'Content-Type': 'text/plain' }).end(`No build in ${buildDir}`);
    return;
  }
  const html = file.endsWith('.html');
  response.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': html ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  createReadStream(file).pipe(response);
});

server.listen(port, () => {
  console.log(`serve-web: ${buildDir} on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
