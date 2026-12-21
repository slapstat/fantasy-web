import { defineConfig, devices } from '@playwright/test';
import { TIME_ZONE } from './e2e/mock-bff/clock.ts';

/**
 * The runs against the mock BFF, beside the staging suite in `playwright.config.ts` (which this
 * file leaves alone, as `e2e.yml` runs it): the safety net of the move to React
 * (docs/REACT-MIGRATION.md, "The e2e suite").
 *
 * - `parity-desktop` and `parity-mobile`: every route in every session, its title, its
 *   accessibility tree and a full-page screenshot, compared with baselines taken from the build
 *   before a change (`npm run e2e:parity -- --update-snapshots`, then `npm run e2e:parity`).
 *   The baselines are gitignored: fonts render differently from machine to machine.
 * - `characterization`: flows that pin how the app behaves today where no unit spec does.
 * - `perf`: the tables' re-sort timings — the projection editor's, the baseline for wave 10a,
 *   Who's Hot's leaderboard, wave 6a's, and the Streamer Planner's free agents, wave 8's — one at
 *   a time (`npm run e2e:perf` runs one worker).
 *
 * The web is at E2E_WEB_URL (default http://localhost:4200), built against the mock on
 * MOCK_BFF_PORT (default 8080, the dev environment's apiUrl). The mock is started here unless
 * one is listening already; E2E_SERVE_WEB=1 also serves the production-like build
 * (`npm run e2e:build-web`) on E2E_WEB_URL's port.
 */
const webUrl = process.env['E2E_WEB_URL'] ?? 'http://localhost:4200';
const mockPort = process.env['MOCK_BFF_PORT'] ?? '8080';
const node =
  'node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --disable-warning=ExperimentalWarning';

const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  outputDir: './test-results/mock',
  // Next to the specs, gitignored (`e2e/__snapshots__/`): a baseline is the build before a change
  // on this machine, never a file another machine produced.
  snapshotPathTemplate: '{testDir}/__snapshots__/{projectName}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: 0,
  workers: process.env['CI'] ? 2 : 4,
  timeout: 90_000,
  // No HTML report and no trace in CI, as for the staging suite: the repo is public and its
  // artifacts are readable by anyone signed in to GitHub.
  reporter: process.env['CI'] ? [['github'], ['list']] : 'list',
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', maxDiffPixels: 0 },
  },
  use: {
    baseURL: webUrl,
    locale: 'en-US',
    timezoneId: TIME_ZONE,
    launchOptions: {
      args: [
        // Lazy images would load as a full-page screenshot scrolls past them, or not at all.
        '--disable-features=LazyImageLoading',
        // Text on a layer of its own (a sticky header) is drawn in grey, elsewhere in colour
        // subpixels, and which layers exist changes from run to run: grey everywhere holds still.
        '--disable-lcd-text',
        '--force-color-profile=srgb',
      ],
    },
    trace: process.env['CI'] ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'parity-desktop',
      testMatch: 'parity/**/*.e2e.ts',
      use: { ...desktop, reducedMotion: 'reduce' },
    },
    {
      name: 'parity-mobile',
      testMatch: 'parity/**/*.e2e.ts',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
      },
    },
    {
      name: 'characterization',
      testMatch: 'characterization/**/*.e2e.ts',
      use: desktop,
    },
    {
      // One test at a time, measured alone: other tests beside it would be measured too.
      name: 'perf',
      testMatch: 'perf/**/*.e2e.ts',
      fullyParallel: false,
      use: desktop,
    },
  ],
  webServer: [
    {
      command: `${node} e2e/mock-bff/server.ts`,
      url: `http://localhost:${mockPort}/__mock/health`,
      env: { MOCK_BFF_PORT: mockPort },
      reuseExistingServer: true,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    ...(process.env['E2E_SERVE_WEB'] === '1'
      ? [
          {
            command: `${node} e2e/web/serve-web.ts`,
            url: webUrl,
            env: { E2E_WEB_PORT: new URL(webUrl).port || '80' },
            reuseExistingServer: true,
          },
        ]
      : []),
  ],
});
