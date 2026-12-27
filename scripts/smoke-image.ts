/**
 * Checks a running web image (docs/REACT-MIGRATION.md): nginx sends each URL to the app
 * `route-owners.json` names, a React page carries the headers nginx.conf gives Angular's and a CSP
 * that lets exactly its own inline scripts run, both apps' scripts are served and kept, and a
 * browser opens a React page under that CSP. The web-image workflow runs it, with a throwaway
 * route given to React for the image it builds:
 *
 *   node scripts/smoke-image.ts <base-url>
 */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { REACT_PRERENDERED } from '../src/app/shared/react-prerendered.ts';
import { isReactRoute, REACT_ROUTES } from '../src/app/shared/route-owners.ts';
import {
  claimedBy,
  inlineScriptHashes,
  locationsOf,
  onlyRedirects,
} from './render-nginx-routes.ts';

const [base] = process.argv.slice(2);
if (!base) {
  throw new Error('Usage: node scripts/smoke-image.ts <base-url>');
}

const failures: string[] = [];
function check(ok: boolean, what: string): void {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) {
    failures.push(what);
  }
}

async function request(path: string, method = 'GET', headers: Record<string, string> = {}) {
  const response = await fetch(base + path, { method, headers, redirect: 'manual' });
  return { status: response.status, headers: response.headers, body: await response.text() };
}

const REACT = 'window.__reactRouterContext';
/** Angular's page: its root element, and none of React Router's. React's shell draws an `<app-root>` too. */
const isAngular = (html: string) => html.includes('<app-root') && !html.includes(REACT);
/** The route the web-image workflow gives React for the image, which no React page answers. */
const THROWAWAY = '/smoke-check/:id';
const sampleOf = (route: string) => route.replace(/:[^/]+/g, 'smoke');

/** nginx.conf's location that only redirects `path` before either app sees it, if any. */
const nginxConf = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8');
const locations = locationsOf(nginxConf);
const redirectOf = (path: string) => {
  const claimant = claimedBy(locations, path);
  return claimant && onlyRedirects(nginxConf, claimant) ? claimant : null;
};

/** The scripts a page loads by address. */
const scriptsOf = (html: string) =>
  [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+\.js)"/g)].map(([, src]) => src);

/** The sources of a policy's `script-src`. */
const scriptSources = (policy: string) =>
  (/(?:^|;\s*)script-src ([^;]*)/.exec(policy)?.[1] ?? '').split(' ');

// Every URL nobody gave React is still Angular's, and so is its prerendered page.
for (const path of ['/', `/no-such-page-${Date.now()}`]) {
  check(!isReactRoute(path), `${path} is Angular's by route-owners.json`);
  const page = await request(path);
  check(page.status === 200 && isAngular(page.body), `${path} is Angular's`);
  check(
    !(page.headers.get('content-security-policy') ?? '').includes("'sha256-"),
    `${path} has Angular's CSP, which allows no inline script`,
  );
}
const angular = await request('/');
for (const script of scriptsOf(angular.body).slice(0, 3)) {
  const file = await request(`/${script.replace(/^\//, '')}`);
  check(
    file.status === 200 && (file.headers.get('cache-control') ?? '').includes('immutable'),
    `Angular's ${script} is served and kept for a year`,
  );
}

check(REACT_ROUTES.length > 0, 'React owns a route in this image (the workflow gives it one)');
for (const route of REACT_ROUTES) {
  const sample = sampleOf(route);
  const pages: string[] = [];
  for (const path of [sample, `${sample}/`]) {
    check(isReactRoute(path), `${path} is React's by route-owners.json`);
    const page = await request(path);
    // An old address nginx sends on (`= /refunds`) is answered with its redirect, as before.
    if (redirectOf(path)) {
      check(page.status === 301, `${path} is nginx's redirect`);
      continue;
    }
    pages.push(path);
    check(page.status === 200 && page.body.includes(REACT), `${path} is React's`);
    check(page.headers.get('cache-control') === 'no-cache', `${path} is never kept stale`);
    check(page.headers.get('x-frame-options') === 'DENY', `${path} cannot be framed`);
    const policy = page.headers.get('content-security-policy') ?? '';
    check(policy.includes("frame-ancestors 'none'"), `${path} has the enforced CSP`);
    const sources = scriptSources(policy);
    check(
      !sources.includes("'unsafe-inline'"),
      `${path}'s CSP allows no inline script but its own`,
    );
    check(
      inlineScriptHashes(page.body).every((hash) => sources.includes(hash)),
      `${path}'s CSP allows each of its inline scripts`,
    );
    check(
      page.body.includes('needs JavaScript turned on'),
      `${path} says what SlapStat is without JavaScript`,
    );
    // A prerendered page is served its own file, the shell and the page drawn; any other route,
    // React's SPA page.
    check(
      page.body.includes('<app-root') === REACT_PRERENDERED.includes(sample),
      REACT_PRERENDERED.includes(sample)
        ? `${path} is served its prerendered page`
        : `${path} is served React's SPA page`,
    );
  }
  const [first] = pages;
  if (first) {
    const posted = await request(first, 'POST');
    check(posted.status === 200 && posted.body.includes(REACT), `a POST to ${first} gets the page`);
  }
}

// A share link asked for by a chat app's preview fetcher is not the page but the BFF's document,
// and its card the BFF's picture. No BFF runs here, so nginx answers that it could not reach one.
for (const path of ['/s/smoke', '/s/smoke/og-image.png']) {
  const preview = await request(path, 'GET', { 'user-agent': 'Mozilla/5.0 (Discordbot/2.0)' });
  check(
    preview.status === 502 && !preview.body.includes(REACT) && !isAngular(preview.body),
    `${path} is the BFF's for a crawler`,
  );
  check(
    preview.headers.get('x-frame-options') === 'DENY',
    `${path} has the security headers for a crawler`,
  );
}
check(
  (
    (
      await request('/s/smoke', 'GET', { 'user-agent': 'Mozilla/5.0 (Discordbot/2.0)' })
    ).headers.get('content-security-policy') ?? ''
  ).includes("frame-ancestors 'none'"),
  "a crawler's preview has the enforced CSP",
);

const react = await request(sampleOf(REACT_ROUTES[0] ?? '/'));
const reactScripts = scriptsOf(react.body).filter((src) => src.startsWith('/react-assets/'));
check(reactScripts.length > 0, "React's page loads its scripts from /react-assets/");
for (const script of reactScripts) {
  const file = await request(script);
  check(
    file.status === 200 && (file.headers.get('cache-control') ?? '').includes('immutable'),
    `${script} is served and kept for a year`,
  );
}
check(
  (await request('/react-assets/no-such-file.js')).status === 404,
  'a missing React script is a 404',
);

// The page in a browser: its scripts run under the CSP, the router starts, and the catch-all answers
// the throwaway route, which has no page, with React's not-found page.
check(REACT_ROUTES.includes(THROWAWAY), `React owns ${THROWAWAY} in this image (the workflow's)`);
const browser = await chromium.launch();
try {
  const tab = await browser.newPage();
  const refused: string[] = [];
  tab.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) {
      refused.push(message.text());
    }
  });
  await tab.goto(base + sampleOf(THROWAWAY));
  const shown = await tab
    .getByRole('heading', { name: 'Page not found' })
    .waitFor({ timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(shown, "a browser runs React's page under the CSP: the router answers it");
  check(refused.length === 0, 'the browser refused nothing for the CSP');
  refused.forEach((message) => console.log(`     ${message}`));
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error(`${failures.length} check(s) failed`);
  process.exitCode = 1;
}
