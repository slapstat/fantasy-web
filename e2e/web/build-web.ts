import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Builds the web as the Dockerfile does, pointed at the mock BFF: the Dockerfile's own `sed`
 * substitutions applied to `environment.prod.ts`, then Angular's production build into
 * `dist/e2e-web/browser` and React's into `dist/e2e-web/react` (both read that file, as in the
 * image), then the file put back as it was.
 *
 *   node e2e/web/build-web.ts               # API at http://localhost:8080
 *   MOCK_BFF_PORT=8381 node e2e/web/build-web.ts
 *
 * The substitutions are read from the Dockerfile rather than copied here, so a build arg added
 * there reaches this build too. Every build arg can be overridden by an environment variable of
 * its own name (`NEW_LANDING_ENABLED=true node e2e/web/build-web.ts`); `BUILD_ARGS` below is the
 * set the parity baselines are taken with, recorded in docs/REACT-MIGRATION.md. A baseline and
 * its comparison must be built with the same set.
 *
 * The build prerenders /, /premium, /terms, /privacy and /register and asks the API for its
 * features while doing so (DEPLOYMENT.md), so the mock has to answer: one already listening on
 * the port is used, otherwise this starts one for the build and stops it after.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const mockPort = Number(process.env['MOCK_BFF_PORT'] ?? 8080);
const outputPath = join(root, 'dist', 'e2e-web');

const BUILD_ARGS: Record<string, string> = {
  API_URL: `http://localhost:${mockPort}`,
  APP_ENV: 'production',
  APP_VERSION: '',
  // A client id draws the "Continue with Google" button, as in production; it only builds the
  // address of Google's consent page, which no run follows.
  GOOGLE_CLIENT_ID: 'mock-client-id.apps.googleusercontent.com',
  FACEBOOK_APP_ID: '',
  FACEBOOK_LOGIN_ENABLED: '',
  // Empty: nothing is sent anywhere, and no script is fetched for either.
  POSTHOG_KEY: '',
  SENTRY_DSN: '',
  YAHOO_SYNC_DISABLED: '',
  PREMIUM_COMING_SOON: '',
  PREMIUM_BASE_PRICE_USD: '4.99',
  // Every switch that adds something to a page is on, as every runtime feature is (the mock's
  // GET /features), so the parity pages draw every feature the build has. The two that choose
  // between two versions of a page are on production's side: the classic landing page and each
  // page's own notices.
  ESPN_LEAGUES_ENABLED: 'true',
  WHOS_HOT_ENABLED: '',
  OFFSEASON_ENABLED: '',
  SPREADSHEET_IMPORT_ENABLED: 'true',
  MANUAL_RANKING_ENABLED: 'true',
  TIERS_ENABLED: 'true',
  SHARED_NOTICE_ENABLED: '',
  NEW_LANDING_ENABLED: '',
};

const environmentFile = join(root, 'src', 'environments', 'environment.prod.ts');

/** The Dockerfile's `-e "s|<placeholder>|${<ARG>}|g"` lines for environment.prod.ts. */
function dockerfileSubstitutions(): { placeholder: string; arg: string }[] {
  const dockerfile = readFileSync(join(root, 'Dockerfile'), 'utf8');
  const stage = dockerfile.slice(0, dockerfile.indexOf('src/environments/environment.prod.ts') + 1);
  const found = [...stage.matchAll(/-e "s\|([^|]+)\|\$\{([A-Z0-9_]+)\}\|g"/g)].map((m) => ({
    placeholder: m[1],
    arg: m[2],
  }));
  if (found.length === 0) {
    throw new Error('No substitutions found in the Dockerfile: has its sed line changed shape?');
  }
  return found;
}

function substituted(source: string): string {
  let result = source;
  for (const { placeholder, arg } of dockerfileSubstitutions()) {
    const value = process.env[arg] ?? BUILD_ARGS[arg];
    if (value === undefined) {
      throw new Error(`The Dockerfile substitutes ${arg}, which build-web.ts has no value for.`);
    }
    result = result.replaceAll(placeholder, value);
  }
  return result;
}

async function mockListening(): Promise<boolean> {
  try {
    const response = await fetch(`http://localhost:${mockPort}/__mock/health`);
    return response.ok;
  } catch {
    return false;
  }
}

async function startMock(): Promise<ChildProcess | null> {
  if (await mockListening()) {
    return null;
  }
  const child = spawn(
    process.execPath,
    [
      '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
      '--disable-warning=ExperimentalWarning',
      join(root, 'e2e', 'mock-bff', 'server.ts'),
    ],
    { env: { ...process.env, MOCK_BFF_PORT: String(mockPort) }, stdio: 'inherit' },
  );
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await mockListening()) {
      return child;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  child.kill();
  throw new Error(`The mock BFF did not start on port ${mockPort}.`);
}

const original = readFileSync(environmentFile, 'utf8');
const restore = (): void => writeFileSync(environmentFile, original);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    restore();
    process.exit(130);
  });
}

const mock = await startMock();
let status = 1;
try {
  writeFileSync(environmentFile, substituted(original));
  rmSync(outputPath, { recursive: true, force: true });
  const require = createRequire(import.meta.url);
  const ng = require.resolve('@angular/cli/bin/ng.js');
  const build = spawnSync(process.execPath, [ng, 'build', `--output-path=${outputPath}`], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NG_CLI_ANALYTICS: 'false' },
  });
  status = build.status ?? 1;
  if (status === 0) {
    // React Router writes its build where react-router.config.ts says, dist/react; the client half
    // is what the image serves, copied beside Angular's.
    const reactRouter = join(root, 'node_modules', '@react-router', 'dev', 'bin.cjs');
    const react = spawnSync(process.execPath, [reactRouter, 'build'], {
      cwd: root,
      stdio: 'inherit',
    });
    status = react.status ?? 1;
    if (status === 0) {
      // The pages with a link preview of their own, as `npm run build` writes them.
      const previews = join(root, 'scripts', 'write-link-previews.mjs');
      status = spawnSync(process.execPath, [previews], { cwd: root, stdio: 'inherit' }).status ?? 1;
    }
    if (status === 0) {
      cpSync(join(root, 'dist', 'react', 'client'), join(outputPath, 'react'), { recursive: true });
    }
  }
} finally {
  restore();
  mock?.kill();
}
process.exit(status);
