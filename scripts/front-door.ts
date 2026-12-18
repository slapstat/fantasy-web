import { type ChildProcess, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin, ProxyOptions } from 'vite';
import { isReactRoute } from '../src/app/shared/route-owners.ts';

/**
 * Where React's dev server keeps its own files (its modules, Vite's client, its HMR socket), so
 * that every other path can be Angular's: both dev servers are Vite, and both claim `/@vite/`.
 * Only in development; a build serves React's files from `/react-assets/`.
 */
export const REACT_DEV_BASE = '/__react/';

export interface FrontDoorOptions {
  /** The port `ng serve` listens on behind the front door. */
  readonly angularPort: number;
  /** `ng serve --configuration`, for `npm run start:staging`. */
  readonly configuration?: string;
  /** An `ng serve` already running, to send Angular's pages to instead of starting one. */
  readonly angularUrl?: string;
}

/**
 * Where React's dev server answers a request for a page React owns: under its base, which Vite
 * strips again before React Router sees the request (React Router reads the URL the request
 * arrived with). Null for every other request, which is Angular's.
 */
export function reactDevPath(
  url: string,
  isReact: (pathname: string) => boolean = isReactRoute,
): string | null {
  const pathname = url.split(/[?#]/)[0];
  return isReact(pathname) ? REACT_DEV_BASE.slice(0, -1) + url : null;
}

/**
 * The proxy that puts Angular's dev server behind React's: everything outside React's base goes
 * to `ng serve`, Angular's HMR socket included, except a page React owns.
 */
export function angularProxy(
  target: string,
  isReact: (pathname: string) => boolean = isReactRoute,
): Record<string, ProxyOptions> {
  return {
    [`^/(?!${REACT_DEV_BASE.slice(1)})`]: {
      target,
      ws: true,
      // A socket upgrade (no response object) is always Angular's: React's goes to its base.
      bypass: (req, res) =>
        res ? (reactDevPath(req.url ?? '/', isReact) ?? undefined) : undefined,
    },
  };
}

/**
 * One address for both apps on a dev box, as nginx gives them in the image: React's dev server in
 * front answers the pages `route-owners.json` gives React, and Angular's `ng serve`, started behind
 * it on its own port, answers everything else with its own live reload. Stopping the front door
 * stops `ng serve` with it.
 */
export function frontDoor(options: FrontDoorOptions): Plugin {
  const target = options.angularUrl ?? `http://localhost:${options.angularPort}`;
  return {
    name: 'slapstat:front-door',
    // Only the dev server: the build's own preview server (React Router renders the SPA page
    // through one) is a `serve` too, and with this proxy it would ask `ng serve` for the page.
    apply: (_config, env) => env.command === 'serve' && !env.isPreview,
    config: () => ({ base: REACT_DEV_BASE, server: { proxy: angularProxy(target) } }),
    configureServer(server) {
      // React Router's type generation starts a server with no address of its own: nothing to
      // put in front of.
      const { httpServer } = server;
      if (!httpServer || server.config.server.middlewareMode) {
        return;
      }
      const { logger } = server.config;
      // Vite names its own address with React's base, which is not where the pages are.
      httpServer.once('listening', () =>
        logger.info(
          `  SlapStat: http://localhost:${server.config.server.port}/ (Angular's pages from ${target})`,
        ),
      );
      if (options.angularUrl) {
        return;
      }
      const angular = startAngular(options.angularPort, options.configuration);
      let closing = false;
      const stop = () => {
        closing = true;
        if (angular.exitCode === null) {
          angular.kill();
        }
      };
      // A front door with nothing behind it would answer every Angular page with a proxy error.
      angular.once('exit', (code) => {
        if (!closing) {
          logger.error(`ng serve stopped (exit code ${code}), so the front door stops too.`);
          void server.close().finally(() => process.exit(code || 1));
        }
      });
      httpServer.once('close', stop);
      process.once('exit', stop);
    },
  };
}

function startAngular(port: number, configuration: string | undefined): ChildProcess {
  const require = createRequire(import.meta.url);
  const ng = join(dirname(require.resolve('@angular/cli/package.json')), 'bin', 'ng.js');
  const args = [ng, 'serve', '--port', String(port)];
  if (configuration) {
    args.push('--configuration', configuration);
  }
  // No input: asked whether to take another port, `ng serve` would wait for an answer nobody sees.
  // PORT is the front door's, and `ng serve` would take it over its --port.
  return spawn(process.execPath, args, {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, PORT: String(port) },
  });
}
