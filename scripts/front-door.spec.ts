// @vitest-environment node
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import {
  angularProxy,
  frontDoor,
  IDLE_CONNECTION_MS,
  isReactRequest,
  REACT_DEV_BASE,
  reactDevPath,
} from './front-door';

const isReact = (pathname: string) => /^\/privacy\/?$/.test(pathname);

describe('reactDevPath', () => {
  it("puts a page React owns under React's base, query and all", () => {
    expect(reactDevPath('/privacy?from=terms', isReact)).toBe('/__react/privacy?from=terms');
    expect(reactDevPath('/privacy/', isReact)).toBe('/__react/privacy/');
  });

  it("leaves every other request to Angular: its pages, its files, Vite's own paths", () => {
    for (const url of ['/', '/terms', '/privacy.js', '/main.js', '/@vite/client', '/?token=x']) {
      expect(reactDevPath(url, isReact), url).toBeNull();
    }
  });
});

describe('isReactRequest', () => {
  const HTML = 'text/html,application/xhtml+xml,*/*;q=0.8';

  it('gives React every page a browser opens, whatever its address, once Angular serves none', () => {
    for (const pathname of ['/', '/home', '/no-such-page']) {
      expect(isReactRequest(pathname, HTML), pathname).toBe(true);
    }
  });

  it('leaves the files a page asks for to ng serve', () => {
    expect(isReactRequest('/slapstat-logo.png', 'image/avif,image/webp,*/*;q=0.8')).toBe(false);
    expect(isReactRequest('/main.js', '*/*')).toBe(false);
    expect(isReactRequest('/robots.txt')).toBe(false);
  });
});

/**
 * The front door's proxy in a real Vite dev server, with a stand-in for `ng serve` behind it that
 * answers every request with its own path, and React's pages answered by a stand-in for React
 * Router's handler, which runs after Vite has taken its base off the path.
 */
describe('the front door', () => {
  let angular: Server;
  let vite: ViteDevServer;
  let base: string;
  let angularConnections = 0;

  beforeAll(async () => {
    angular = createServer((req, res) => res.end(`angular ${req.url}`));
    angular.on('connection', () => angularConnections++);
    await new Promise<void>((resolve) => angular.listen(0, '127.0.0.1', resolve));
    const target = `http://127.0.0.1:${(angular.address() as AddressInfo).port}`;
    vite = await createViteServer({
      configFile: false,
      logLevel: 'silent',
      // React Router's own: no HTML fallback of Vite's in front of its handler.
      appType: 'custom',
      base: REACT_DEV_BASE,
      server: { port: 0, host: '127.0.0.1', proxy: angularProxy(target, isReact), ws: false },
      plugins: [
        {
          name: 'react-router-stand-in',
          configureServer: (server) => () =>
            server.middlewares.use((req, res) =>
              res.end(`react ${req.originalUrl ?? ''} as ${req.url}`),
            ),
        },
      ],
    });
    await vite.listen();
    base = `http://127.0.0.1:${(vite.httpServer?.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await vite.close();
    angular.close();
  });

  const answer = (path: string) =>
    new Promise<{ body: string; connection: string | undefined }>((resolve, reject) => {
      request(base + path, { headers: { accept: 'text/html' } }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ body, connection: res.headers.connection }));
      })
        .on('error', reject)
        .end();
    });
  const page = async (path: string) => (await answer(path)).body;

  it("gives Angular every page React does not own, and Angular's own files", async () => {
    expect(await page('/')).toBe('angular /');
    expect(await page('/terms?x=1')).toBe('angular /terms?x=1');
    expect(await page('/main.js')).toBe('angular /main.js');
    expect(await page('/@vite/client')).toBe('angular /@vite/client');
  });

  it("keeps connections open to the browser and to ng serve, as a page's modules arrive", async () => {
    const before = angularConnections;
    const answers = [];
    for (const path of ['/a.js', '/b.js', '/c.js']) {
      answers.push(await answer(path));
    }

    expect(answers.map((each) => each.connection)).toEqual(Array(3).fill('keep-alive'));
    expect(angularConnections - before).toBeLessThanOrEqual(1);
  });

  it('lets go of an idle connection before ng serve would close it', () => {
    expect(IDLE_CONNECTION_MS).toBeLessThan(createServer().keepAliveTimeout);
  });

  // React Router renders the URL the request arrived with, which is the page's own.
  it('gives React the pages it owns, under the address the browser asked for', async () => {
    expect(await page('/privacy?from=terms')).toBe(
      'react /privacy?from=terms as /privacy?from=terms',
    );
  });
});

describe('frontDoor', () => {
  const plugin = frontDoor({ angularPort: 4299 });
  const apply = plugin.apply as (
    config: object,
    env: { command: string; isPreview?: boolean },
  ) => boolean;

  it('runs in the dev server only, never in a build or its preview server', () => {
    expect(apply({}, { command: 'serve' })).toBe(true);
    expect(apply({}, { command: 'serve', isPreview: true })).toBe(false);
    expect(apply({}, { command: 'build' })).toBe(false);
  });

  it("sends Angular's requests to ng serve on the port it is given", () => {
    const config = (
      plugin.config as () => { base: string; server: { proxy: Record<string, { target: string }> } }
    )();

    expect(config.base).toBe(REACT_DEV_BASE);
    expect(Object.values(config.server.proxy)[0].target).toBe('http://localhost:4299');
  });
});
