# End-to-end tests (Playwright)

Full-stack E2E that drive a real browser against the **deployed staging app**
(`https://staging.slapstat.com`): the `*.spec.ts` files, run by `playwright.config.ts`.

The `*.e2e.ts` files are a second suite, run by `playwright.mock.config.ts` against a production
build of this checkout and the mock BFF in `mock-bff/` (synthetic data only): the parity pages,
the characterization flows and the table timing the move to React is measured against. How to run
them: `docs/REACT-MIGRATION.md`, "The e2e suite".

## Run locally

```bash
npx playwright install chromium   # once
npm run e2e
```

The landing, login-form, invalid-login and projection-persistence tests need no
setup — the last two register their own throwaway account. The **signed-in**
tests require a dedicated throwaway staging account:

```bash
E2E_EMAIL=e2e@slapstat.com E2E_PASSWORD=… npm run e2e
```

Point the run somewhere else with `E2E_BASE_URL` (defaults to staging).

## CI

`.github/workflows/e2e.yml` runs the suite against staging on every merge to
`master`, daily at 06:00 UTC, and on manual dispatch. A failing run opens (or
comments on) an issue labelled `e2e-red`, and a green run closes it — see the note in
CLAUDE.md for why. Runs are serialised: a newer one cancels an older, since they all test
the same deployed staging. To enable the signed-in tests there, add repo secrets `E2E_EMAIL` and
`E2E_PASSWORD` for a dedicated staging test account. Without them those tests are
skipped (they never fail the run).

Because the tests hit the _deployed_ app, they are not run per-PR (a PR's code is
not on staging until it merges and deploys) — trigger them manually after a
deploy, or rely on the daily run.
