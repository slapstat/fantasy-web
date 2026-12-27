# Moving `fantasy-web` from Angular to React

The plan and the record of moving this app from Angular 22 to React, one route at a time. Tracking
issue: #1295; why, and what was chosen over what: `DECISIONS.md`, 2026-12-18. The shape follows
Återkraft's move (its `docs/REACT-MIGRATION.md`), adapted to an app that is live, sells Premium and
is in the middle of a season.

This file is updated by every wave: its status in [Waves](#waves), what it found in
[Quirks kept for parity](#quirks-kept-for-parity), its figures in [Baselines](#baselines).

## Why

Alexander's decision, 2026-12-18: React in all his projects, mainly so that later work can build
on shadcn/ui. The move is the framework only. No page changes how it looks, reads or behaves on the
way; shadcn/ui and any redesign come after, as work of their own.

It goes route by route rather than as a parallel rewrite, because SlapStat has paying users
mid-season: every wave ships on its own, can be switched back by flipping the owner of its routes,
and leaves every page it did not touch exactly as it was.

## Rules

- **Parity first.** A wave ports behaviour, markup and styles as they are. No redesign, no copy
  change, no fix of an existing quirk in the same change: those come after, in a PR of their own,
  and the PR that makes one updates [Quirks kept for parity](#quirks-kept-for-parity).
- **No new or changed user-visible text.** Text moves word for word. A text that differs between
  the two apps is a parity bug. Wave 1 points `npm run check:copy`, which scans `src/app/` today,
  at React's files too, so `COPY-RULES.md` holds both.
- **A page is frozen while it is ported.** A change to a page not yet ported lands in Angular and
  is carried over when the page moves; a change to a page already in React lands in React only.
- **Copies that live in both apps are frozen on the Angular side** while both apps use them: the
  shell (header, navigation, footer, banners, toasts) and the shared leaf components (`app-icon`,
  `app-team-logo`, the tooltip, the popover, the dialogs' frame).
- **Nothing Angular is deleted before wave 13**, so every wave can be switched back by flipping the
  owner of its routes.

## Coexistence (waves 1 to 12)

From wave 1 to wave 12 one image serves both apps on one origin.

- **Routing.** `route-owners.json` names the app that owns each route. The image build renders one
  nginx `location` per route from it, so a page moves, or moves back, by changing its owner. The
  five prerendered pages keep their own `index.html` in whichever app owns them.
- **Crossing between apps is a page load.** Angular replaces a moved route by a stub that leaves for
  React, and React's catch-all leaves for Angular's routes. Both go through
  `src/app/shared/leave-for.ts`, whose `pageshow` repair puts right a page the browser restores
  from its back/forward cache, so a reader who signed out in one app finds nothing of theirs one
  press of Back away in the other.
- **The session is shared with no code.** Both apps read the same `localStorage` keys
  (`auth_token`, `is_admin`, `email_verified`, the `slapstat.*` and `slapstat_*` keys), the same
  `sessionStorage` keys (`auth_return_url`, `google_oauth_state`, `slapstat.yahoo-connect-return`,
  `slapstat.pending-projection`, `slapstat_reloaded_for_stale_build`) and the BFF's HttpOnly
  `slapstat_refresh` cookie on `/api/v1/auth`. A format change to any of them lands in both apps
  in one PR.
- **Framework-free modules are imported, not copied.** React imports from `src/app/` what has no
  Angular in it (scoring, labels, formats, storage keys, `leave-for.ts`, the stale-chunk test), so
  no rule can drift between the two copies.
- **Build-time flags** come from the same `src/environments/environment.prod.ts` the Dockerfile
  fills, so one build arg switches a feature in both apps.
- **React's bundles live under a path of their own.** Angular's hashed chunks sit in the build root
  and `publish-assets.sh` copies the root's `*.js` and `*.css` onto the chunk volume both
  containers share during a deploy. React's go under their own directory, `/react-assets/`, which
  wave 1 adds to that script and to nginx with the long cache of Angular's chunks, so neither
  app's files can shadow or prune the other's.
- **Dev server.** React's dev server fronts both apps on port 4200 and proxies Angular's routes to
  `ng serve` on another port: staging's CORS allows only 4200 (`start:staging`).

## Stack

| Concern           | Angular today                                                                                                     | React                                                                                                                                                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework         | Angular 22, standalone, zoneless, signals                                                                         | React 19 + Vite                                                                                                                                                                                                                                                            |
| Routing           | `app.routes.ts`, lazy `loadComponent`, functional guards                                                          | React Router 8, framework mode, `ssr: false`; `/`, `/premium`, `/terms`, `/privacy`, `/register` prerendered, every other route from the SPA fallback                                                                                                                      |
| Server state      | services over `HttpClient`, signals                                                                               | TanStack Query v5 with `retry`, `refetchOnWindowFocus` and `refetchOnReconnect` off: the HTTP layer keeps today's rules                                                                                                                                                    |
| HTTP rules        | interceptors in `src/app/interceptors/`                                                                           | the same rules in one fetch wrapper: retry on 0, 502, 503 and 504 twice, after 250 ms then 500 ms, status 0 only for GET, HEAD and OPTIONS; a 20 s timeout for reads and 60 s for writes; the bearer header; `/api/v1/auth/` with credentials; one shared refresh on a 401 |
| API client        | `ng-openapi-gen` from `specs/bff-openapi.yaml`                                                                    | `openapi-typescript` + `openapi-fetch` from the same pinned spec                                                                                                                                                                                                           |
| Overlays          | CDK overlay, portal and menu (popover, tooltip, user menu)                                                        | Base UI, unstyled, under today's CSS                                                                                                                                                                                                                                       |
| Icons             | `@ng-icons/lucide` behind `<app-icon>`                                                                            | `lucide-react` behind the same sizes (`IconSize`)                                                                                                                                                                                                                          |
| Forms             | Signal Forms in four forms (`auth-form` for sign-in and sign-up, `forgot-password`, `reset-password`, `feedback`) | plain fields, validators as plain functions; no form library. The account forms' inputs are uncontrolled, so a password never reaches the `value` attribute (wave 4); the feedback form's are controlled (wave 5a)                                                         |
| Styles            | component CSS, `styles.css` global                                                                                | CSS Modules with the same rules, `:host` becoming a class on the host element React renders under Angular's name; `styles.css` unchanged and shared                                                                                                                        |
| Unit tests        | Vitest through `ng test`                                                                                          | Vitest + React Testing Library + user-event                                                                                                                                                                                                                                |
| Errors, analytics | `@sentry/browser`, `posthog-js`                                                                                   | the same two packages                                                                                                                                                                                                                                                      |

One CDK use has no counterpart named here yet: `@angular/cdk/drag-drop` reorders the draft's
teams in `draft-setup`, with `@angular/cdk/scrolling` scrolling the settings dialog along while a
team is dragged. Wave 11 picks its replacement and records the choice in `DECISIONS.md`.

## Working on the app

Since wave 1 the React app lives in `app/`, beside Angular's `src/`, in one `package.json`.

- **Run it.** `npm start` serves both apps on <http://localhost:4200>: React's dev server in front
  (`scripts/front-door.ts`, a Vite plugin) proxies every address React does not own to Angular's
  `ng serve` on 4201, which it starts and stops with it, Angular's live reload included.
  `npm run start:staging` does the same against the staging BFF, whose CORS allows port 4200
  only. `PORT` and `ANGULAR_PORT` move the two; `ANGULAR_DEV_URL=http://localhost:4201` uses an
  `ng serve` started by hand. React's own files are under `/__react/` in development and
  `/react-assets/` in a build.
- **Where things are.** `app/root.tsx` is the document (it keeps `src/index.html`'s head, checked
  tag by tag by `root.spec.tsx`); `app/routes.ts` lists React's pages and ends with the catch-all
  `routes/other-app.tsx`, which hands every other address to Angular as a page load (`/` through
  an index route on the same module, since a splat does not match it). `app/http/`
  is the BFF client (`openapi-fetch` over the gitignored `app/api/schema.d.ts`, which
  `npm run generate:api` writes with Angular's client) with Angular's three interceptors as fetch
  layers, and the TanStack Query client. `app/session/`, `app/features/` and `app/reporting/` are
  stores read with `useValue(store)` (`app/store.ts`, over `useSyncExternalStore`), wired once in
  `app/app-services.ts` and `app/entry.client.tsx`. `app/coexistence/` holds the stale-build guard
  over React Router's module cache.
- **Shared, never copied.** A rule both apps obey lives once, framework-free, in `src/app/`, and
  Angular's own services now wrap it: `interceptors/request-policy.ts` (retries, timeouts, the
  auth endpoints), `services/session-rules.ts` (storage keys, the 5 s restore cap, the return-URL
  guard), `services/error-reporter.ts` and `services/analytics-client.ts` (the only importers of
  `@sentry/browser` and `posthog-js`), `shared/crawl-pages.ts` (the indexable pages),
  `shared/route-owners.ts`, `shared/stale-build.ts`, `shared/leave-for.ts`,
  `shared/http-error-rules.ts`, `shared/share-import/share-token.ts`, `pipes/relative-time.ts`,
  `pipes/stat-names.ts`, and the model code a page needs without Angular's injector:
  `services/avatar-image.ts` (the crop's canvas), `services/pending-projection.ts`,
  `services/player-responses.ts`, `services/projection-share-rows.ts` and the cores the four
  model services now subclass (`projection-calculation.ts`, `projection-ranking.ts`,
  `projection-serializer-core.ts`, `stat-info.ts`). Wave 6b added
  `team-power-rankings/power-rankings-error-rules.ts` (Team Power Rankings' and Draft Analysis's
  error messages, read by both apps' `power-rankings-error.ts`), `services/player-scout.ts`
  (Player Scout's reading of the BFF's answers, which `player-scout.service.ts` re-exports), and
  took Angular out of `streamer-planner/planner-schedule.ts` (its `PLANNER_TODAY` token is now
  `planner-today.ts`) and out of the stat-name imports of `planner-free-agents.ts` and
  `draft-mode/league-projection.ts`. Wave 11a added `services/offered-presets.ts`, the presets a page may
  offer (`FeatureService.offeredPresets` and `RestOfSeasonService.offeredPresets` wrap it; React's
  `useRestOfSeason` in `app/projections/rest-of-season.ts` reads it over the runtime flags and the
  season's status, under the key Team Power Rankings reads too).
- **Moving a route.** Set its owner in `route-owners.json` to `react`, put `servedByReact(path)`
  (`src/app/shared/served-by-react.ts`) in place of its Angular route, and add its page to
  `app/routes.ts`. `route-owners.spec.ts` and `app/routes.spec.ts` fail until the three agree.
  The image build (`scripts/render-nginx-routes.ts`) then gives the route an nginx location of its
  own at the end of the server block, and refuses a route an existing location would answer first
  (`^~ /ingest/`, the asset patterns, a shared board's card): move that location first. The
  crawlers of `/s/<token>` are sent to the BFF's preview by a rewrite in the server block itself
  (wave 10b), ahead of every location, so whichever app owns the route answers only people. An
  exact location that only redirects (`= /refunds`, `= /pricing`) is no page and stays: nginx
  answers a page load with its redirect as before, and React's route carries the same redirect
  for a link followed inside the app (`routes/refunds/refunds.tsx`). The location serves the
  route's own prerendered page when React Router wrote one (`<route>/index.html`), else the SPA
  page.
- **The CSP.** React's pages are served `$react_csp`: Angular's policy plus the sha256 of each
  inline script React Router writes into its HTML, computed from the build when the image is
  built. Never `'unsafe-inline'`. An inline event handler or a `javascript:` address fails the
  image build. `web-image.yml` builds the image with a throwaway React route and runs
  `scripts/smoke-image.ts` against it, a browser included, on every PR that touches the image or
  the routing.
- **The checks a React change runs** (all in `pr-checks.yml`): `npm run typecheck:react`
  (route types, then `tsc`), `npm run test:react` (Vitest, jsdom, Testing Library), `npm run lint`
  (type-aware, with the React hooks rules), `npm run format:check`, `npm run check:copy` and the
  template guards in `.github/scripts/` (all of which read `.tsx`), `npm run build`, then
  `npm run check:react-budget`, which holds each React page to what Angular's page for the same
  route loaded ([Baselines](#baselines)).
- **Where pages go.** A page is `app/routes/<page>/<page>.tsx` with its stylesheet and spec beside
  it (`check-copy.mjs` exempts `app/routes/privacy` and `app/routes/terms` from the length caps,
  as it does Angular's legal pages). What several pages use is under `app/shared/`, the shell
  (Angular's `app.ts`) is `app/shell/shell.tsx`, the layout route of `app/routes.ts`. The account
  pages and their parts are under `app/auth/<page>/`, as Angular's are under `src/app/auth/`:
  `check-password-fields.sh` allows a password field there and nowhere else.
- **A page is drawn in the same boxes.** Each ported component renders Angular's host element by
  its name (`<app-privacy>`, `<app-site-footer>`, `<app-toast>`, …, typed in
  `app/custom-elements.d.ts`) around its markup, and the shell keeps an empty `<router-outlet>`
  before the page. Without them a page's root becomes the flex item of `main.app-main`, a footer
  rule written for `app-site-footer` matches nothing, and the boxes move. `:host` is a CSS
  Module class on that element.
- **A module rule weighs one attribute less than Angular's.** Angular's emulated encapsulation
  adds `[_ngcontent-…]` to each compound selector, so its `.nav-avatar` outweighs the global
  `button:focus-visible` in `styles.css`, and the same rule in a CSS Module loses to it (the
  avatar's focus ring went square). Where a global rule of `styles.css` sets the same property on
  the same element, double the class (`.nav-avatar.nav-avatar`) and say why beside it. Watch the
  attributes a library adds too: Base UI's `tabindex="0"` on a menu trigger brought it under
  `[tabindex]:not([tabindex="-1"]):focus-visible`, which weighs three, so `menu-parts.tsx` drops it
  and gives the trigger CDK's `role="button"` instead.
- **Hydration.** A store a page reads during hydration gives the server's value then
  (`createStore(initial, server)` in `app/store.ts`: signed out, consent unknown), and the real one
  straight after, so a prerendered page hydrates without a mismatch and then draws the signed-in
  header. `useHydrated()` and `useDeferWhen(condition)` (`app/shared/defer.ts`) are Angular's
  `@defer`: nothing in the prerendered HTML, loaded once the page runs.
- **A form on a prerendered page is sent by its script alone**: it carries `method="dialog"`, which
  outside a `<dialog>` sends nothing, and its `onSubmit` handles the send once the page runs. The
  browser's own send is a GET with every named field in the address: Enter in the prerendered
  `/register` before its scripts ran put the password there. `check-prerendered-pages.sh` fails a
  build whose served HTML holds a form without it.
- **A prerendered page that needs the BFF** asks it in the route's `loader`, which React Router
  runs only at build time, and exports a `clientLoader` too, so a link followed to the page in the
  browser runs that instead and never asks for the `<route>.data` file the build also writes
  (nginx serves none). `/premium` (wave 9) asks `/api/v1/features`, the one request Angular's
  prerender let through, so the built page lists the perks the BFF serves; the page reads the
  answer from `loaderData` until the browser's own read has landed, so it hydrates on what it was
  built with. The build answers false for anything it cannot vouch for: a build without a BFF lists
  no AI projection.
- **A read Angular made in `ngOnInit`** that changes what the first draw shows goes in a
  `useLayoutEffect`, so its store's synchronous update re-renders before the paint: `/premium`
  marks the plan loading as it arrives, and with `useEffect` a link followed to it painted the plan
  an earlier page read, an enabled Subscribe included, for a frame.
- **Code a page may not need** goes behind `deferredModule(() => import(…))`
  (`app/shared/defer.ts`): a hook that gives the module once loaded, and a `load()` that specs and
  callers can await. The menu does this with Base UI (`app/shared/menu/menu.tsx` is the light
  half, `menu-parts.tsx` the heavy): with it in the initial bundle every React page was 605 kB
  against the 503.09 kB budget.
- **Menus** are `Menu`, `MenuLinkItem` and `MenuItem` from `app/shared/menu/menu.tsx`, with CDK's
  behaviour (its doc comment lists it) and CDK's position (below, start-aligned, flipped at the
  window's edge). Give the trigger as a `<button type="button">` element; it gets the ARIA.
- **Popovers** are `Popover` (`app/shared/popover/popover.tsx`, on Base UI), Angular's
  `[appPopover]`: its doc comment lists the behaviour. It hears its keys on `<body>`, where CDK's
  overlay hears them, and Escape stops there, so a dialog the popover sits in stays open.
  `openPopovers.closeAll()` is what a dialog calls on its way in. The Enter that closes it from a
  value field is spent there (`preventDefault`), in both apps: the focus is back on the trigger
  before the browser sends that Enter's keypress, which a focused button answers with a click, and
  Angular's menus opened again (characterization `popovers.e2e.ts`; React's escaped only because
  Base UI hands the focus back a frame later).
- **Tooltips** are `Tooltip` and `HelpTip` (`app/shared/tooltip/`, `app/shared/help-tip/`),
  Angular's `[appTooltip]` and `<app-help-tip>`. The description goes into a hidden container at
  the end of `<body>`, as CDK's `AriaDescriber` writes it: one message per text, shared by every
  trigger with that text, its id added to the trigger's `aria-describedby` after the trigger's
  own as the trigger is attached; none is written for a tip that says only what the trigger's
  `aria-label` does. A tooltip at rest sets no state and holds nothing of the bubble's, as the
  directive costs nothing until it is hovered: a list draws thousands. A `Tooltip` hands any other
  prop and its ref on to its trigger, so `<Popover trigger={<Tooltip …><button /></Tooltip>}>`
  gives one button both, as Angular puts both directives on one.
- **Dialogs** are `Dialog` (`app/shared/dialog/dialog.tsx`), Angular's hand-built ones: drawn in
  place with their backdrop, `role="dialog"` and `aria-modal`, closed by Escape (no modifier) on
  the document. No backdrop click, focus trap or scroll lock, since Angular's have none;
  `initialFocus` and `returnFocus` for the dialogs that move the focus themselves.
- **Icons** are `<Icon name size>` from `app/shared/icon/icon.tsx`, with Angular's names mapped to
  `lucide-react` (pinned, so an icon's drawing cannot change under a page; `icon.spec.tsx` pins each
  name's paths to `@ng-icons/lucide`'s).
- **Links.** `AppLink` (`app/shared/link/app-link.tsx`) is a client navigation to a React route
  and a page load to Angular's, the same `<a href>` either way; `useLinkActive` is
  `routerLinkActive`'s default match, and `routerHref` writes a query and a fragment as Angular's
  router does. A path that comes from outside the code (a query parameter) goes through
  `routerLinkPath` first, which writes it as `[routerLink]="path"` would: `//host` comes out
  `/host`, so such a link cannot leave the site. `withQueryOf(path, location.search)`
  (`app/shared/link/preserve-query.ts`) is `queryParamsHandling="preserve"`.
- **Guards** are client loaders in `app/session/guards.ts` (`adminGuard`, `authGuard`,
  `demoRedemptionGuard`, the pages' switches, run in Angular's order by the route's loader). A
  page the BFF switches on and off (`roleChangesEnabledGuard`, `startBenchEnabledGuard`,
  `draftAnalysisEnabledGuard`) asks `GET /api/v1/features` afresh on each navigation, as Angular's
  guards do, and sends home where the flag is off or the read fails; `whosHotEnabledGuard` reads a
  build flag. They let a
  navigation through by returning and turn it away by throwing a redirect, which replaces the
  history entry where Angular's router replaces it (the first page, Back and Forward, a replacing
  navigation; `replacesEntry()` in `app/coexistence/navigation-under-way.ts`). `authGuard` writes
  `returnUrl` as Angular's `state.url` (`routerUrl`).
- **A navigation that fails is turned back.** A page whose module fails to load, or whose loader
  throws anything but a redirect or a 404, says so in a toast and leaves the reader where they
  were, as Angular's router does; the next navigation to it tries again
  (`app/coexistence/stale-build-guard.ts`). Only the document's first page, which has nowhere to
  stay, ends on the root's error page. This is why `react-router.config.ts` sets
  `splitRouteModules: false`: React Router imports a split-off `clientLoader` itself, past the
  guarded module cache.
- **Several stylesheets on one component** (Angular's `styleUrls`): import the CSS Modules in
  Angular's order and pass them all to `moduleClasses(shared, own)`. The order holds only while
  one page imports the shared module: once several routes do (the account pages and the feedback
  form share `app/shared/auth-page/`), the build gives it a stylesheet of its own, which React
  Router links after the page's, and the shared rules win where both set a property on the same
  element (the feedback card narrowed, its radios stacked). So a page's rule that overrides a
  shared one doubles its class (`.feedback-card.feedback-card`), which also gives it the weight
  Angular's attribute gave it.
- **A view that replaces the focused element** (`@if … @else`, where sending a form swaps it for
  a confirmation) sets where the next Tab starts. Angular draws each branch before an anchor of
  its own, the first branch's before the second's; give React's the same order with an empty
  `<template />` between them (`routes/feedback/feedback.tsx`), or Tab after sending lands
  somewhere else than in Angular. The side-by-side check finds these: the same keys on master's
  build and the branch's, comparing the focus after each.
- **Pipes** are plain functions (`src/app/pipes/relative-time.ts`). Where a pure pipe's caching
  shows (`relativeTime` reads the clock once per input), memoise on the input (`useMemo`).
  Angular's `| number` is `decimalNumber(value, digitsInfo)` (`src/app/pipes/decimal-number.ts`),
  Angular's own en-US formatter ported, not `Intl.NumberFormat`, which writes a negative number
  that rounds to nothing with its sign (`-0.04` at one place is `0.0` in Angular, `-0.0` in
  `Intl`) and a number past 21 digits in full where Angular goes to `1.2E+23`.
- **Reads a page makes afresh on each visit**, as Angular's components did in `ngOnInit`, are
  queries with `gcTime: 0` (`routes/admin/admin.tsx`), so a second visit shows the loading state
  as Angular's did instead of the last visit's answer. Angular's `resource().isLoading()` is true
  on a reload as well, which is TanStack's `isFetching`, not its `isLoading`
  (`routes/projections/projections.tsx`). A resource keeps its error while it reloads, where
  TanStack clears a query's error as soon as one with no data fetches again: a page whose error
  state has a retry holds the error until the answer lands (`useHeldError`,
  `shared/held-error.ts`), or "Try again" swaps the message for a spinner. It lets the error go
  as soon as other params are asked, as a resource whose params change has none, so going back
  to failed params before the other read answers reads them again. A query key
  is compared by value where `rxResource` compares its params by identity: a computed that builds
  a new object on purpose (Who's Hot's league, so a re-sync reads the rosters again) needs what
  changed in the key (the sync's stamp). One that builds a new object on every pick, whatever
  was picked (the Streamer Planner's stretch, `clampStretch`), counts the picks into the key
  (`stretchAsked`, a `useLinkedState` on the stretch), so the same nights picked again are read
  again, as Angular's resources read them.
- **A callback that lands after the page has gone** (a request's answer) checks `useAlive()`
  (`app/shared/alive.ts`), Angular's `takeUntilDestroyed`. A mutation's own per-call callbacks
  are dropped by TanStack on unmount already.
- **Code a press brings in** loads in the handler (`useParts.load()`, which gives the module, or
  null when it failed and was reported) and is drawn from `useParts.useLoaded()`, which starts no
  load of its own: the spreadsheet import and the share dialog. A failed load is answered as the
  press's own failure would be.
- **A navigation's state** (`router.navigate(…, { state })`, the editor's rename after a copy) is
  React Router's `navigate(to, { state })`, read from `useLocation().state`. One that an Angular
  page hands a page React serves is meant to be carried across by `servedByReact` (the entry is
  added with the state in `history.state.usr`, then the page loads), but does not arrive: see
  wave 10b's differences. No page Angular still serves hands one on. A page that spends its state on arrival replaces `usr` on the entry it stands on,
  keeping React Router's `key` and `idx` (`draft-projection.tsx`, `consumeRenameIntent`).
- **Work to finish before the tab leaves for Angular** (a save the debounce still holds) is
  registered with `useBeforeLeavingForAngular(finish)` (`app/coexistence/before-leaving.ts`): the
  catch-all waits for it, up to 3 s, before the page load, and `AppLink` sends a press on a link to
  one of Angular's pages through the router while anything is registered. In-app, the page's
  unmount does the work, as Angular's `ngOnDestroy` did.
- **Native listeners where React's differ:** React listens to `wheel` passively and fires
  `onChange` on every keystroke. Where Angular's `(wheel)` prevents the page's scroll, or its
  `(change)` reads a field once it is committed, attach the native listener in an effect
  (`routes/profile/avatar-crop-dialog.tsx`, the spreadsheet import's heading row), or in the
  ref callback of a field that comes and goes with its view (the Streamer Planner's dates and
  demo slider, `useBoundField`, which writes the `[value]` too). A date field sends `input` on
  every digit of a typed year. React calls no `onMouseEnter` on a disabled button, select or
  input, where the browser still fires one: the tooltip listens for the browser's own hover
  (wave 7), as Angular's host listener did.
- **Angular's component effects run before the template is checked**, so a port that sets state
  from one sets it while rendering (compare what the effect read last time, then `setState`;
  React draws again before it commits), not in `useEffect`, which paints a frame of the value
  before the effect and sends its requests twice. Who's Hot's five range effects are one pure
  function, `followRangeEffects`, applied that way.
- **A `[value]` binding** is `useBoundValue(value)` or, for a `<select>` whose options are drawn
  by a loop, `useBoundSelectValue(value)` (`app/shared/bound-value.ts`,
  `bound-select-value.ts`): an uncontrolled field written only when the bound value changes, as
  Angular's binding writes it. A number the page clamps back to the value it already held leaves
  the typed one in the box, as in Angular; a controlled input would snap it back. A
  `linkedSignal`, or a `model` the component also sets itself, is `useLinkedState(value, source)`
  (`app/shared/linked-state.ts`): state that resets when its source changes.
- **A linked value picked by hand in the press that moved its source.** `useLinkedState`'s setter
  keeps the deps it held, so a press that sets the source and then the value (the draft picker's
  follow sets the kind, then the board) has the value worked out again at the next render, and
  the pick dropped; Angular's linked signal takes in the source's change before the set. The
  draft picker's `selection` (`routes/draft-start/use-draft-start.ts`) holds `deps: null` after a
  pick by hand and takes in the deps at the next render instead (wave 11a).
- **A resource's `reload()`** does nothing while a read is still out, where TanStack's `refetch()`
  drops that read for a new one: the draft picker reloads with `refetch({ cancelRefetch: false })`.
  Its `update` is `cancelQueries` then `setQueryData`, which drops a read under way as Angular's
  does (wave 11a).
- **A league's table and a league's field.** `LeagueProjectionTable`
  (`app/shared/league-projection-table/`) is Draft Mode's league table, which Team Power Rankings
  draws (wave 6b); nothing else does, as `/drafts/:id/summary` only leads to Draft Mode (wave
  11b). `LeagueField` (`app/shared/league-field/`) is the Streamer Planner's league field, a
  platform's tabs over its league picker, which Start/Bench and Player Scout draw, and the
  Streamer Planner too.
- **A league's settings, set before a board exists.** `LeagueSettingsControls`
  (`app/shared/league-settings-controls/`), with the `LeagueSettingsMenu`, `RosterSlotsEditor`,
  `ColumnsMenu` and `StatWeightsEditor` it and its callers draw, each in `app/shared/` with its
  own spec: the Streamer Planner's demo draws them (wave 8) and the projection editor will
  (wave 10a). Each of Angular's two-way bindings is a value and its `onXChange`, which hands
  back the whole new value, as the Angular hosts bind it.
- **A page spec whose Angular original mocked the children** (ng-mocks, reading their inputs)
  keeps them real in React and reads the drawn page, which also tests how the page wires them.
  Where a child draws a figure rounded, or not at all, wrap it to record its props and still
  draw the real one (`routes/streamer-planner/streamer-planner.spec.tsx`).
- **A page's state as one hook.** Player Scout's component class is `usePlayerScout()`
  (`routes/player-scout/use-player-scout.ts`): its signals, computeds, linked signals and methods
  under their Angular names, returned as one model that `PlayerScoutView({ page })` draws, so the
  page spec reads the state where Angular's read `componentInstance`. The scout table's shared
  stylesheet is `app/shared/free-agents-table/free-agents-table.module.css`, and the planner's
  phone query `usePlannerLayout()` (`app/shared/planner-layout.ts`).
- **A page model outside React** (Draft Mode, wave 11b). Draft Mode's class is 1,700 lines whose
  methods read a signal they have just set and whose replies and 5 s poll read the board as it is
  when they land, which state read from a render's closure would not give. So the class is
  ported member for member into a framework-free factory, `createDraftModePage(deps)`
  (`routes/draft-mode/draft-mode-page.ts`), over `page-signals.ts`: a signal is a callable cell
  (`draft()`, `draft.set(x)`), `linked(sources, compute)` is a `linkedSignal` (reset when a source
  is written), and `memo(inputs, compute)` a costly `computed`. `useDraftMode()` makes the page
  once per visit, draws it again on every write (`useSyncExternalStore`), attaches it in a layout
  effect (`ngOnInit` once; strict mode's second attach keeps the replies on their way) and detaches
  it on leaving, which drops every reply still out and stops the poll. Angular's constructor
  effects are `runEffects()`, run in a layout effect after each draw, before the browser paints;
  each does nothing once it has acted, so running more often changes nothing. The page spec reads
  the model as Angular's read `componentInstance` (`render-draft-mode.tsx` is the harness).
- **Drag and drop** is `@dnd-kit/core`, `@dnd-kit/sortable` and `@dnd-kit/modifiers` (Draft
  Settings' team order, `routes/draft-mode/draft-setup/`), set to CDK's: a pointer sensor that
  starts after 5 px, the y axis only, the handle alone, its announcements off, the row sliding
  into place inline (a transition on the row, not dnd-kit's own, which jumps in Chromium), and no
  keyboard sensor: the handle keeps Angular's own keys (the arrows, Home and End move a team and
  the focus stays on the handle), so dnd-kit's keyboard dragging, a second and different way, is
  left off (an option for Alexander).
- **Tables.** Angular's `appTableScroll` and `appPinnedTableHeader` directives are
  `useTableScroll` and `usePinnedTableHeader` (`app/shared/table-scroll/`,
  `pinned-table-header/`), ref callbacks on the same wrapper, on cores both apps read
  (`table-scroll.ts`, `pinned-table-header.ts`). `useRowWindow(list, bodyRef)` and `RowSpacer`
  (`app/shared/row-window/`) are `rowWindow`, measured after the table's own renders where
  Angular measured after the app's. jsdom has no `ResizeObserver` and no `matchMedia`:
  `app/test-setup.ts` gives every spec an inert one of each, and a spec that needs a match spies
  on `window.matchMedia`.
- **A Yahoo connect's way back to a page React serves.** Angular's landing page claims the link
  and hands the remembered page back in memory (`YahooConnectReturnService.take`); the move to
  React's page is a page load, so `servedByReact` carries the page over in the tab's
  `sessionStorage` (`carryOver`, dropped after 10 s), React takes it as it starts
  (`claimHandBack` in `entry.client.tsx`) and the page asks `returnedTo(url)`
  (`app/leagues/connect-return.ts`), once: Who's Hot reopens its import dialog.
- **The account forms** use no library (wave 4). A field is `useField()` (`app/auth/form-field.ts`): its value
  and whether it is touched, by Signal Forms' rule (on blur; every field when the form is sent,
  which sends nothing while one is invalid). Its box is uncontrolled, `{...field.input}`: a
  controlled input has React copy each keystroke, a password included, into the `value`
  attribute. The rules are plain functions both apps can read (`src/app/auth/auth-validation.ts`),
  and `auth-validation.spec.ts` holds them to the errors Signal Forms itself reports, message,
  kind and order. `useFormName()` gives the fields Signal Forms' names (`ng.form0.email`), which
  password managers read; the feedback form, whose fields nothing fills in, goes without (wave 5a).
- **What a request asks for.** Every call to the BFF carries the `Accept` header Angular's
  generated client sends for that operation: `application/json` unless the spec answers something
  else (`*/*` for an empty answer, an image type for a picture). `acceptLikeAngular`
  (`app/http/accept.ts`) is a middleware on `api`; `accept.spec.ts` reads every generated
  function and fails when an operation's header is not the table's.
- **An error's message** comes from one set of rules both apps use
  (`src/app/shared/http-error-rules.ts`), each telling it how to read a status: `messageForError`,
  `isConnectivityError` and the rest in `src/app/shared/http-error.ts` and `app/http/http-error.ts`.
- **Something a page does once, as it arrives** (spends Google's `state`, confirms an address with
  its token) is guarded by a ref, not by the effect alone: strict mode runs an effect twice in
  development, and the second would fail over the first. A page rendered at build time reads its
  query only once hydrated (`useHydrated()`): `/register` was built without one, and hydration
  would keep the built page's links and subtitle.
- **The e2e build serves both apps.** `npm run e2e:build-web` builds React into
  `dist/e2e-web/react` after Angular, and `e2e:serve-web` answers a React route from it as nginx
  does (its prerendered page, else the SPA page), so the characterization and parity suites run
  against the routes as owned.
- **What crossing apps costs.** Every crossing is a page load. The catch-all takes the current
  history entry's place where the navigation that reached it would have (the first page, Back and
  Forward, `navigate(to, { replace: true })`), read off the navigation under way
  (`replacesEntry()`), so a guard's redirect into Angular leaves no entry for Back to bounce off.
  A page load drops what lives in the page, and two things must not be dropped. The toasts on
  screen go along both ways (`Notifications.carryOver`/`takeCarried`, through the tab's
  `sessionStorage`, gone after 10 s): the editor that cannot find a board says so on its way to
  the list, which React serves. And a page that has work left registers it with the app's
  before-leaving list, which the crossing waits for, up to 3 s, before it leaves: the editor sends
  the edit its debounce still holds and waits for the answer, which its `ngOnDestroy` did when My
  Projections was Angular's (characterization `editor.e2e.ts`). React's list is
  `beforeLeavingForAngular` (`app/coexistence/before-leaving.ts`), which the catch-all and
  `AppLink` wait on. Angular's, `BeforeLeavingForReact`, stays in place with nothing routed
  registered since wave 10a: the editor was the only page, and its Angular component
  (`draft-projection.ts`), which still registers, is no longer routed. A tab closed or reloaded
  still loses that edit, as it always has.

## Waves

| Wave | What moves                                                                                                                                                                                                                                                                                                                                       | Routes                                                                                            | Status               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | -------------------- |
| 0    | Safety net: mock BFF, parity and characterization suites, baselines, this plan                                                                                                                                                                                                                                                                   | none                                                                                              | done (#1297)         |
| 1    | Scaffold: React app beside Angular, nginx route owners, HTTP layer, session, Sentry and PostHog, CI                                                                                                                                                                                                                                              | none                                                                                              | done (#1298)         |
| 2    | Shell and shared leaf components; the policy pages, as an SPA                                                                                                                                                                                                                                                                                    | `/privacy` `/terms` `/refunds`                                                                    | done, with 3 (#1302) |
| 3    | Prerendering for the policy pages                                                                                                                                                                                                                                                                                                                | `/privacy` `/terms`                                                                               | done, with 2 (#1302) |
| 4    | Sign-in, `/register` prerendered                                                                                                                                                                                                                                                                                                                 | `/login` `/register` `/forgot-password` `/reset-password` `/verify-email` `/auth/google/callback` | done (#1307)         |
| 5a   | Admin and feedback; a failed navigation turned back as Angular's                                                                                                                                                                                                                                                                                 | `/admin` `/feedback`                                                                              | done (#1304)         |
| 5b   | Home, profile, the projections list; the popover, tooltip and dialog primitives                                                                                                                                                                                                                                                                  | `/home` `/profile` `/projections`                                                                 | done (#1306)         |
| 6a   | The table pieces (table scroll, pinned header, row window, team logo, position chips, player picker, toggle switch, position and team filters, the projections table header) and the league import pieces (import button, platform tabs, notice, synced line, cookie field, ESPN cookie help, the league sync cards and their dialog); Who's Hot | `/whos-hot`                                                                                       | done (#1311)         |
| 6b   | The smaller tools; the league table (`LeagueProjectionTable`) and the league field (`LeagueField`)                                                                                                                                                                                                                                               | `/role-changes` `/team-power-rankings` `/start-bench` `/draft-analysis`                           | done (#1312)         |
| 7    | Player Scout; the scout table's shared stylesheet (`free-agents-table.module.css`) and the planner's phone layout (`usePlannerLayout`)                                                                                                                                                                                                           | `/player-scout` `/fa-scout`                                                                       | done (#1313)         |
| 8    | Streamer Planner; the league settings pieces the editor reuses (`LeagueSettingsControls`, `LeagueSettingsMenu`, `StatWeightsEditor`, `RosterSlotsEditor`, `ColumnsMenu`)                                                                                                                                                                         | `/streamer-planner`                                                                               | done (#1315)         |
| 9    | Premium, prerendered                                                                                                                                                                                                                                                                                                                             | `/premium` `/pricing` `/account`                                                                  | done (#1309)         |
| 10a  | The projection editor and the new-projection page; the editor's table (its row arithmetic shared, `ProjectionsTableRows`), the starting-point preview, the notices and the full-season question                                                                                                                                                  | `/projections/new` `/projections/:id` `/projections/:board/draft`                                 | done (#1327)         |
| 10b  | A shared board; the press carried across sign-up (`pending-press.ts`) and the board's rows (`shared-board-rows.ts`), shared by both apps                                                                                                                                                                                                         | `/s/:token`                                                                                       | in review            |
| 11a  | The draft picker; the presets the BFF's switches and the season leave on offer (`offered-presets.ts`, `useRestOfSeason`)                                                                                                                                                                                                                         | `/draft`                                                                                          | done (#1318)         |
| 11b  | Draft Mode (on React by June); its board panels, Draft Settings (teams reordered with dnd-kit) and the sync warning dialog                                                                                                                                                                                                                       | `/draft/new/preset/:preset` `/draft/new/board/:board` `/drafts/:id` `/drafts/:id/summary`         | done (#1323)         |
| 12   | The landing page, prerendered, and the catch-all; Angular serves no page                                                                                                                                                                                                                                                                         | `/` `**`                                                                                          |                      |
| 13   | Angular, its dependencies and the coexistence layer removed, two weeks after 12 is in prod                                                                                                                                                                                                                                                       | none                                                                                              |                      |

Every URL of `src/app/app.routes.ts`, with what a port has to carry. A guard listed here runs before
the page's chunk loads, and its redirect is part of the page's behaviour. The parity suite fails if
a route is added to `app.routes.ts` without a page of it here and in `e2e/parity/routes.ts`.

| URL                         | Wave | Angular component                                                                                                                 | Guards                                                                            | Query, fragment, redirects                                                                                                                                                                                                                         |
| --------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                         | 12   | `LandingComponent` (`landing/landing.ts`) with `NEW_LANDING_ENABLED`, else `ClassicLandingComponent` (`landing/classic-landing/`) | `landingRedirectGuard`                                                            | `?yahoo=confirm#link=<code>` claims a Yahoo link, `&account=service` through the admin API; `?yahoo=error&reason=`; a signed-in reader goes to `/home`, an admin's Yahoo outcome to `/admin`, a remembered page back to it. Prerendered, indexable |
| `/home`                     | 5b   | `HomeComponent`                                                                                                                   | `authGuard`, `demoRedemptionGuard` (a landing-demo edit waiting → `/projections`) | `?yahoo=connected` or `?yahoo=error&reason=` from the landing guard, read by nothing                                                                                                                                                               |
| `/draft`                    | 11a  | `DraftStartComponent`                                                                                                             | `authGuard`                                                                       | `?start=` (one value only: a repeated `start` names no preset)                                                                                                                                                                                     |
| `/draft/new/preset/:preset` | 11b  | `DraftModeComponent`                                                                                                              | `authGuard`                                                                       |                                                                                                                                                                                                                                                    |
| `/draft/new/board/:board`   | 11b  | `DraftModeComponent`                                                                                                              | `authGuard`                                                                       |                                                                                                                                                                                                                                                    |
| `/drafts/:id`               | 11b  | `DraftModeComponent`                                                                                                              | `authGuard`                                                                       |                                                                                                                                                                                                                                                    |
| `/drafts/:id/summary`       | 11b  | redirect                                                                                                                          |                                                                                   | → `/drafts/:id`                                                                                                                                                                                                                                    |
| `/team-power-rankings`      | 6b   | `TeamPowerRankingsComponent`                                                                                                      | `authGuard`                                                                       | `?draft=`                                                                                                                                                                                                                                          |
| `/draft-analysis`           | 6b   | `DraftAnalysisComponent`                                                                                                          | `authGuard`, `draftAnalysisEnabledGuard`                                          |                                                                                                                                                                                                                                                    |
| `/projections`              | 5b   | `ProjectionListComponent`                                                                                                         | `authGuard`                                                                       |                                                                                                                                                                                                                                                    |
| `/projections/new`          | 10a  | `ProjectionCreateComponent`                                                                                                       | `authGuard`                                                                       | `?start=`                                                                                                                                                                                                                                          |
| `/projections/:board/draft` | 10a  | redirect                                                                                                                          |                                                                                   | → `/draft/new/board/:board`                                                                                                                                                                                                                        |
| `/projections/:id`          | 10a  | `DraftProjectionComponent`                                                                                                        | `authGuard`                                                                       | reads `slapstat.yahoo-connect-return` on the way back from Yahoo                                                                                                                                                                                   |
| `/s/:token`                 | 10b  | `SharedProjectionComponent`                                                                                                       | none, on purpose                                                                  | links to `/login` and `/register` with `?returnUrl=&reason=`; nginx serves crawlers the BFF's preview document instead                                                                                                                             |
| `/whos-hot`                 | 6a   | `WhosHotComponent`                                                                                                                | `whosHotEnabledGuard`, `authGuard`                                                | reopens the import dialog on the way back from Yahoo (the landing page hands the page back)                                                                                                                                                        |
| `/streamer-planner`         | 8    | `StreamerPlannerComponent`                                                                                                        | `authGuard`                                                                       |                                                                                                                                                                                                                                                    |
| `/player-scout`             | 7    | `PlayerScoutComponent`                                                                                                            | `authGuard`, `playerScoutEnabledGuard`                                            |                                                                                                                                                                                                                                                    |
| `/fa-scout`                 | 7    | redirect                                                                                                                          |                                                                                   | → `/player-scout`                                                                                                                                                                                                                                  |
| `/role-changes`             | 6b   | `RoleChangesComponent`                                                                                                            | `authGuard`, `roleChangesEnabledGuard`                                            |                                                                                                                                                                                                                                                    |
| `/start-bench`              | 6b   | `StartBenchComponent`                                                                                                             | `authGuard`, `startBenchEnabledGuard`                                             |                                                                                                                                                                                                                                                    |
| `/admin`                    | 5a   | `AdminComponent`                                                                                                                  | `adminGuard`                                                                      | `?yahoo=connected` or `?yahoo=error&reason=`                                                                                                                                                                                                       |
| `/privacy`                  | 2, 3 | `PrivacyComponent`                                                                                                                |                                                                                   | prerendered, indexable                                                                                                                                                                                                                             |
| `/terms`                    | 2, 3 | `TermsComponent`                                                                                                                  |                                                                                   | `#refunds`; prerendered, indexable                                                                                                                                                                                                                 |
| `/refunds`                  | 2    | redirect                                                                                                                          |                                                                                   | → `/terms#refunds` (and nginx's 301)                                                                                                                                                                                                               |
| `/premium`                  | 9    | `PremiumComponent`                                                                                                                |                                                                                   | `?checkout=success`; prerendered, noindex                                                                                                                                                                                                          |
| `/pricing`, `/account`      | 9    | redirect                                                                                                                          |                                                                                   | → `/premium` with the query kept (and nginx's 301)                                                                                                                                                                                                 |
| `/feedback`                 | 5a   | `FeedbackComponent`                                                                                                               | `authGuard`                                                                       | `?from=`                                                                                                                                                                                                                                           |
| `/profile`                  | 5b   | `ProfileComponent`                                                                                                                | `authGuard`                                                                       | `#username` focuses the username field once the account has loaded                                                                                                                                                                                 |
| `/login`                    | 4    | `LoginComponent`                                                                                                                  |                                                                                   | `?returnUrl=`                                                                                                                                                                                                                                      |
| `/register`                 | 4    | `RegisterComponent`                                                                                                               |                                                                                   | `?returnUrl=`, `?reason=`; prerendered, indexable                                                                                                                                                                                                  |
| `/auth/google/callback`     | 4    | `GoogleCallbackComponent`                                                                                                         |                                                                                   | `?code=&state=`, `?error=`                                                                                                                                                                                                                         |
| `/forgot-password`          | 4    | `ForgotPasswordComponent`                                                                                                         |                                                                                   |                                                                                                                                                                                                                                                    |
| `/reset-password`           | 4    | `ResetPasswordComponent`                                                                                                          |                                                                                   | `?token=`                                                                                                                                                                                                                                          |
| `/verify-email`             | 4    | `VerifyEmailComponent`                                                                                                            |                                                                                   | `?token=`                                                                                                                                                                                                                                          |
| `**`                        | 12   | `NotFoundComponent`                                                                                                               |                                                                                   |                                                                                                                                                                                                                                                    |

## What every wave passes before it merges

1. **The specs of what moved are ported scenario for scenario.** The PR body lists the `it()` count
   per area before and after, and it never drops. Wave 0's count: 2,971 tests in 208 files as
   Vitest counts them (each `it.each` row counts once). By occurrences of `it(`, `it.each(` and
   `test(` in `src/app/<area>/**/*.spec.ts`: `services` 424, `draft-projection` 403, `shared` 368,
   `draft-mode` 256, `player-scout` 229, `streamer-planner` 206, `whos-hot` 132,
   `shared-projection` 92, `models` 82, `projection-create` 67, `draft-start` 64,
   `team-power-rankings` 59, `projection-list` 46, `profile` 45, `app` (root) 43, `auth` 41,
   `guards` 39, `landing` 30, `admin` 28, `interceptors` 27, `start-bench` 27, `premium` 25,
   `draft-analysis` 17, `pipes` 14, `role-changes` 13, `feedback` 9, `home` 6, `terms` 5,
   `privacy` 4, `not-found` 1: 2,805 in all.
2. **The flows and the parity comparison.** `npm run e2e:characterization` passes against the build
   with the wave's routes on React, and `npm run e2e:parity` matches baselines taken from the build
   just before, on the mock BFF (below).
3. **A side-by-side pass in the browser**, keyboard and every dialog the wave's pages open
   included.
4. **The `angular-parity-reviewer` agent on every ported component**, every high-severity finding
   fixed. It comes with the angular-to-react plugin: a session without the plugin has not done this
   check and says so in the PR.
5. **Type check, production build and the bundle budget.** No React route loads more than its
   Angular route did ([Baselines](#baselines)).
6. **Then staging, then a production release**, which is Alexander's.

## The e2e suite

Two Playwright configs share `e2e/`. `playwright.config.ts` runs the `*.spec.ts` flows against
deployed staging (`npm run e2e`, daily in `e2e.yml`); nothing below changes them.
`playwright.mock.config.ts` runs the `*.e2e.ts` files against a production build of this checkout
and the mock BFF:

```
npm run e2e:build-web          # ng build into dist/e2e-web, React into dist/e2e-web/react, flags as the Dockerfile sets them, API on the mock
E2E_WEB_PORT=4200 npm run e2e:serve-web   # serves it the way nginx does (in another terminal)
npm run e2e:characterization   # the flows: session, autosave, Yahoo's return, checkout, stale build, dialogs
npm run e2e:parity -- --update-snapshots  # baselines: title, accessibility tree, full-page screenshot per page
npm run e2e:parity             # the comparison against those baselines
npm run e2e:perf               # the table's re-sort timing (reported, not asserted)
```

The config starts the mock BFF itself (`npm run e2e:mock-bff`) unless one already answers, and the
web server too with `E2E_SERVE_WEB=1`. Ports: `MOCK_BFF_PORT` (8080) and `E2E_WEB_URL`
(`http://localhost:4200`); build with the same `MOCK_BFF_PORT` the run uses.
`npm run e2e:typecheck` type-checks the mock, its fixtures and the suites.

**The mock BFF** (`e2e/mock-bff/`) is a small Node server, run as TypeScript by Node itself, with no
dependency of its own. It answers every endpoint the pages call on load and in the flows, from
synthetic fixtures built in code and typed against the generated API models, so a spec change that
breaks a fixture fails the type check. Nothing in it comes from staging or production, and no name
in it is a real person's: the pool is about 1,000 skaters and 100 goalies generated from a seed.
Every runtime flag of `GET /api/v1/features` is on. Signing in is a fake JWT in
`localStorage.auth_token`, whose subject names one of four personas (visitor, user, Premium user,
admin) and the account it uses, so parallel tests never share an account's state. Its control
endpoints under `/__mock/` (reset an account, read its request log, make it Premium as Stripe's
webhook would) are for the suites only.

**The build** applies the Dockerfile's own substitutions to `environment.prod.ts` (read from the
Dockerfile, so a new build arg reaches it), with every switch that adds something to a page on
(ESPN leagues, the spreadsheet import, hand ranking, tiers: the last two are off in both
environments today, and a port still keeps them), the classic landing page and production's
notices, and no PostHog or Sentry. Any build arg can be overridden by an environment variable of
its name; a baseline and its comparison are built with the same set.

**Determinism.** The clock is fixed at 2026-12-16 03:00 UTC (evening of 2026-12-15 in New York,
the time zone every run uses), animations and the caret are off, Chromium renders text without LCD
antialiasing, and requests to any host but the two local ones are cut (club crests from the NHL's
CDN get one stub image). The editor's flows run on the real clock: RxJS's `debounceTime` reads
`Date.now()`, and with the date fixed the autosave never fires. The two that say an edit was not
saved (a reload inside the debounce, undo back to the start) install Playwright's clock and hold
it (`pauseAt`), moving it on a step at a time with `runFor`: on the real clock a busy machine let
the 1.2 s run out between two steps and saved the board half-way. Each test, and each repeat of
one under `--repeat-each`, signs in with an account of its own.

**The parity run is a diff, not a golden file.** Build and serve the code before a change, take the
baselines, then build and serve the code after it and compare. Baselines (`e2e/__snapshots__/`)
are gitignored and stay on the machine that took them, because fonts render differently from one
machine to the next. Serve the baseline build with its own checkout's `e2e:serve-web`: the
server picks the app for each route from the `route-owners.json` beside it, so a branch's server
looks for a moved route in the old build's React folder, finds no page and fails those baselines
(wave 9). `parity-desktop` (1280×800) and `parity-mobile` (390×844) visit 46 pages
four times each (signed out, user, Premium, admin), and a test fails if a route of `app.routes.ts`
has no page in `e2e/parity/routes.ts`.

**CI.** `pr-checks.yml`'s `characterization` job builds this branch against the mock and runs the
flows on every PR. The parity and perf projects run locally only: their baselines are per machine.

## Quirks kept for parity

Found by reading the code or pinned by `e2e/characterization/`. A port keeps every one; changing
one is a PR of its own that updates this list.

**Session and guards**

- `adminGuard` trusts `is_admin` from storage without waiting for the session to be restored. It
  only hides UI: the BFF enforces admin on every admin endpoint. A signed-out visit to `/admin`
  lands on `/login?returnUrl=%2Fprojections`, not on a `returnUrl` of `/admin`.
- A guarded page sends a visitor to `/login?returnUrl=<the whole address>`, query and fragment
  included, encoded once more (`/projections?y=a%20b#frag` becomes
  `returnUrl=%2Fprojections%3Fy%3Da%2520b%23frag`). The redirect replaces the history entry: Back
  goes to the page before the guarded one.
- Signing in finishes on `returnUrl` as a new history entry, so Back returns to the login form;
  signing out lands on `/login` as a new entry too, and Back from there goes to the page signed out
  of, which bounces to `/login?returnUrl=…` without adding an entry. Signing out leaves only the
  analytics consent in `localStorage`.

**Yahoo's return**

- A remembered start page (`slapstat.yahoo-connect-return`) is returned to exactly as remembered:
  Yahoo's `?yahoo=…` is not added, so the page cannot tell a connect from a plain visit except
  through that same key. Without one the reader lands on `/home?yahoo=connected` (or
  `?yahoo=error&reason=link_expired` when the BFF no longer knows the code, `reason=claim_failed`
  when the fragment carries none), and `/home` reads none of it.
- A plain `?yahoo=error` with nothing remembered goes to `/home` without its query; an admin's goes
  to `/admin` with all of it. A signed-out `?yahoo=confirm` drops the query and shows the landing
  page.

**The editor**

- Autosave waits 1.2 s after the last edit (`AUTOSAVE_DEBOUNCE_MS`). Leaving the page in-app
  flushes a waiting save in `ngOnDestroy`; a reload or a closed tab inside the window loses it.
- Edits that end where the board began send no save: a save compares with the board as last
  saved, and on opening, the board as loaded.
- Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y are handled on the whole document, except in a text field that
  is not a stat cell: there they are left to the browser. Undo covers stat edits and columns, not
  stat weights.

**Dialogs and Escape** (no dialog closes on a backdrop click; `check-backdrop-clicks.sh`)

- Escape does not close the share dialog (its Close button does) or the "Set to 84 games?"
  question (Cancel does).
- Escape closes the league-import dialog, the spreadsheet import, the picture crop, the draft's
  settings, "Finish the draft?" and "Remove pick #N?". On a synced board the platform switch's
  "Disconnect your Yahoo league?" takes the first Escape and the league dialog the second.
- Removing a draft's latest pick asks nothing; an earlier pick asks first.

**Checkout and stale builds**

- `/premium?checkout=success` reads the plan twice on arrival (as the session starts, and by the
  page), then every 2 s; at 30 s it gives up (14 reads after the first two), says confirmation has
  not arrived and offers "Check again", which reads once. The address keeps `?checkout=success`
  after the welcome.
- After that give-up, "Check again" on a plan that still reads free offers Subscribe: nothing
  starts the wait again. A signed-out visitor at `/premium?checkout=success` is thanked for
  subscribing above the sign-in card, and the wait runs its 30 s reading nothing.
- While the plan loads, the free card already says "Your current plan".
- A checkout or portal address that arrives after the page was left still sends the browser to
  Stripe: Angular's subscription is not tied to the page.
- A lazy chunk that fails to load reloads the page once (`slapstat_reloaded_for_stale_build`); a
  second failure shows "Couldn't load that page. Please refresh and try again." On a first visit
  the reader is then left on `/`, the router's empty tree, with nothing drawn under the header.
  After an in-app click the reload is of the page clicked from, whose own navigation clears the
  mark, so each further click reloads again rather than saying anything.

**The shell and its menus** (wave 2)

- The burger menu's Premium item is never gold: `.nav-menu-item--premium` comes before
  `.nav-menu-item` in `app.css` at the same weight, so the plain item's colour wins.
- "Draft" in the header is marked current on every path starting `/draft` or `/projections`:
  `/drafts/:id` and `/draft-analysis` light it as well as `/draft`.
- Space on a link item of a menu closes the menu and follows nothing; Enter follows the link.
- The unverified-email banner keeps "Verification email sent" for the rest of the visit, since it
  lives in the shell, and a failed resend shows its message and reports nothing.

**The sign-in pages** (wave 4)

- The whole card has a native tooltip, "Sign in" or "Create account": the form's `title` input
  is set as plain text, so Angular writes it onto `<app-auth-form>` as the attribute too.
- A signed-in visitor can open `/login` and `/register` and sign in again: no guard sends them on.
- One message for every failure: the forgotten-password form says "Couldn't complete the request"
  offline as well; the reset and verify pages say the link "is invalid or has expired" for a 5xx
  or no answer too; signing in says "Invalid email or password." for every refusal that is not a
  lost connection (a 400, a 403, a 429).
- The busy state of sign-in and sign-up ends as the next page starts loading, so the button is
  live again while it loads, and a second press sends a second request.
- The error banner stays while the fields are edited, until the form is sent again.
- Confirming an address writes `email_verified=true` for whoever is signed in on the browser, or
  for nobody.
- Back to Google's callback after a sign-in says "Google sign-in failed.": the `state` was spent.
- "Email is too long." and "Password must be at most 72 characters." can only be reached by a
  filled-in value: `maxlength` stops typing at 254 and 72. The forgotten-password page's "Back to
  sign in" keeps the query; the reset page's "Back to sign in" and "Go to sign in" do not.

**Admin and feedback** (wave 5a)

- "Sync started. Waiting for the result…" types its ellipsis rather than showing the moving dots:
  Angular's sits in `admin.ts`, which `check-pending-states.sh` does not read, so the guard names
  React's line as an exception.
- When the Premium list fails to load, the admin page says "Couldn't load Premium members." and
  "Nobody has Premium yet." together. A sync run's "just now" does not move on while the page is
  open, and an open "Earlier runs" stays open when a new run takes the top.
- The Yahoo return banner looks `reason` and `detail` up in a plain object, so `?reason=toString`
  (any `Object.prototype` key) puts a function's source text in the banner. A repeated key is a
  list and matches nothing.
- The feedback summary's `maxlength="120"` stops typing and pasting at 120 characters, so "Summary
  is limited to 120 characters." never shows to a reader. A submit refused for empty fields leaves
  an earlier error banner up: the banner clears only when a send starts.

**Home, profile and the projections list** (wave 5b)

- `/home?yahoo=connected` and `?yahoo=error`, where Yahoo's return used to land, are read by
  nothing.
- The projections list turns into the spinner on any reload, a delete's included, and a delete
  has no in-flight state of its own. "Create a copy" has none either: a second press anywhere is
  ignored while one runs. The card's menu stays open after a Share or a copy that failed.
- A demo save that fails keeps the stash, and tries again only on the next page load.
- The share dialog has no Escape. Opened for a second board while it is open, it keeps the first
  board's share. A publish that answers after it closed still counts as shared.
- The crop dialog closes on Escape mid-upload (the upload goes on, and a failure shows under the
  picture), and the picture can still be dragged and zoomed while it saves. A second picture
  chosen while it is open (by keyboard, past the dialog) is saved cropped by the first one's
  square: the dialog shows the picture it opened with.
- On the profile, the account is read twice on a cold load (the shell and the page); `#username`
  takes the focus once; "Saved" stays up while the name is edited again, and the field keeps
  what was typed, not the trimmed name; a failed upload's error stays under the picture after the
  dialog is closed; "Signing out" stays on the button after a sign-out everywhere that worked.
- The share-link import reads any 400 as "That's a link to your own projection.", and a link it
  cannot read after an "already following" note keeps the note's colour.
- The spreadsheet import reads its heading row once it is committed (Enter, leaving the field,
  the spinner) and keeps a number out of range in the field. A new sheet resets "not found" but
  not "different spelling". Escape anywhere on the page closes it, and does nothing while it
  saves.
- A tooltip whose text is cleared and comes back stays hidden until the next hover or focus;
  Escape never closes one; a `HelpTip` hovered and then clicked closes. Enter closes a popover
  only from a number, text or untyped field, not from a search box.

**Who's Hot and the league import** (wave 6a)

- A free account is put back on the last 5 each time the entitlement read settles again. While
  the seasons load, or for a season the server lists and `SEASONS` does not, the dropdown shows
  2025-26 whatever is measured. The pool is read with no league synced; a league named `""` gets
  the "Sync your league" prompt while its splits are still asked for.
- Hovering the lit preset pill turns its label white on the hover tint, about 1.2:1, the free
  account's one live pill included: a bug in both apps.
- A range box keeps a number out of range when the clamp lands on the value it already held, and
  the end handle can stay drawn at 0 beside a box that says 1. A last game that is no finite
  number (`1e400`) clamps to the first game.
- The position and team filters show "All players" and "All teams" on a fresh draw whatever their
  value is (`[value]` is written before the options are drawn), and their ids are fixed, so two
  on one page would share one. The player picker's pill counts picked players the pool no longer
  holds. "Available only"'s tip would read "…roster in null" without a league name; the switch
  shows only with one.
- The table's scroll region reads its `aria-label` once. The pinned header gives up for good on a
  wrapper that has no `<thead>` when it attaches.
- The import dialog has no initial focus, no trap, no focus return and no backdrop close. The
  platform-switch question hears Escape only while the focus is in its card; elsewhere Escape
  closes the dialog. The platform tabs are `role="tab"` without arrow keys or a tab panel, and
  every synced line is a `role="status"` of its own.
- The Yahoo card shows its placeholder for a league the account no longer lists and still offers
  Re-sync, which syncs that league. While nothing is synced here, any change to the remembered
  league, a Yahoo one chosen elsewhere included, empties the typed ESPN league id.
- When "Import league" turns into "Synced with …" under the focus, the next Tab starts after the
  new button (each branch of `@if … @else` is drawn before an anchor of its own).

**The smaller tools** (wave 6b)

- Role Changes: the empty line blames the stretch ("…enough over the last 5 games…") even where
  the search, the position or Min GP emptied the list. Both lineup badges take one colour from
  the line move, so a power-play drop beside a line promotion is drawn green. A skater the lineup
  page lists on no line, not out and on no power-play unit gets an empty listing.
- Team Power Rankings: a remembered Yahoo league is read before the league list says the account
  still has it, and a fast failure shows "Couldn't read that league" until the list drops it. A
  `?draft=` that is not one of the account's finished drafts is still ranked, by the default
  projection, under "Select a league…" and an empty heading. The ESPN card handing over the league
  it already shows reads it again. The season's status is read once for the whole app, a failure
  included, as Angular's root `RestOfSeasonService` reads it.
- The league table sorts and opens teams on a click only: no `tabindex`, no key, and its
  `aria-expanded` sits on a row the keyboard cannot reach. Its tabs are `role="tab"` without a tab
  panel or arrow keys. Open teams and "Show all" keep teams the data no longer holds, and "All
  games" is kept across the two breakdowns. A column one team has no value in gives every chip in
  it no colour (`NaN`); no league sends one.
- Start/Bench: the remembered league is read in full (lineup, settings, rest of season, schedule)
  before the league list confirms it. "Today" and the last day are fixed when the page opens. The
  date box keeps a typed date out of range when the clamp lands on the day already shown, and an
  emptied box stays empty under the day's name. A failed settings read hides the lineup on every
  day until "Try again"; a failed rest-of-season read only drops a name from the activation line.
  The schedule is read per day, not per league. The league field's label has the fixed id
  `planner-league-label`.
- Draft Analysis: "No picks match these filters." sits left, its `text-align: center` losing to
  the table's cells. Neither table has a `.table-scroll` shell, so the scroll shadow is drawn down
  the section, not the table. The filters reset only when a league is picked in the select, so
  "Show picks" can land on the empty row; the league's heading is empty until the list lands, and
  the Premium line shows for an auction draft too.

**Player Scout** (wave 7)

- While the list reloads, the team and club options go and the pool or club select shows its
  first option, the filter still applied: the select can say "Available players" over team X's
  list. The pool, club, lineup role, positions, search, movers, depth, day and order carry over
  to another league, so a team pool from one league reads "No player on X has a projection." in
  the next. "All" pressed while already all sends the list back to its first page. A league
  opened from memory before the list lands keeps its key for a name; nothing shows it.
- The TOI column and a TOI category share a sort key. The IR divider spans six columns whatever
  the table has. On a desktop, a dimmed trade row's lineup gain is grey, not green, and through
  the change lens takes the small grey "today" style. Dead CSS kept: `.note`, `.scout-table
.rank-col .heading`, and the drop chip's `app-position-chips` colour override, which nothing
  reaches; stale CSS comments kept as written.
- The compare menu: Home and End find the weekday from 2024-01-01, so before 2024 they go the
  wrong way; ArrowLeft from 1 November redraws a disabled day for a frame (cells reused by
  index); the arrows stop at the first kept day, so a picked day older than that cannot be
  reached by key; the pill's click starts the month over on closing too, and no other way of
  closing does. The month's id (`compare-menu-month`) is fixed.
- The depth field keeps a typed number past the clamp while the floor it clamps to holds still.
- The league field keeps the planner's wording and ids on this page: `planner-league-label`,
  "Fantasy platform to plan a league from", and the ESPN card's `purpose="planner"`.

**The Streamer Planner and the league settings pieces** (wave 8)

- Picking the nights on screen again (the lit preset pressed, a date typed that clamps to the
  stretch shown) reads the schedule, the free agents, the user's team and the leading days again,
  and ticks every night again: each pick is a new stretch to Angular's resources.
- While the weeks load, with a league chosen and its settings in, the free agents card says "No
  available player has a projection in these categories." and the roster card "Your team isn't in
  this league.": a read of the team not started yet counts as not found. Retrying the team's read
  turns the free agents card to its spinner too.
- A press on a night's mark in the roster table never closes its tip (Angular's tooltip hides
  before the press toggles it, so it always ends shown). The Off mark and a yellow run toggle
  theirs.
- A league the account no longer lists, remembered from an earlier visit, is read once
  (settings, free agents, the team) before the league list drops it, and can show "Couldn't load"
  for that moment (read from the code, not reproduced).
- A weight is written back as soon as what is typed is a number that changes it: "4," put in at
  once (pasted) shows "4"; typed a key at a time, "4,5" reads as 4.5. Text that is no number yet
  ("-", ".", "-0", an emptied box) is held and writes nothing, in both apps (`typedNumber`,
  `src/app/shared/decimal-input.ts`): until then it was read as 0 and written back, so "-2" typed
  over goals against's -1 ended at +2. A weight left half-typed goes back to the stored one.
  League setup's size and goalie minimum, the roster slots and a column's decimals set a whole
  number in range as it is typed and keep anything else as typed (a number past either end, a
  fraction) until the box is left, by a blur or by the Enter that closes its menu: then it is
  rounded, held to the range and written into the box, and an emptied box shows the stored value
  again, in both apps (`src/app/shared/whole-number-field.ts`). Until then each key was clamped:
  "14" typed over a league size of 12 ended at 24, the "1" held to 2 before the "4".
- Pressing the league type already pressed hands back a new settings object. The columns menu's
  tabs are `role="tab"` without arrow keys or a tab panel, and any tab pressed, the open one
  included, clears its search. The fields' ids are fixed (`league-size-input`, `weight-<stat>`),
  so two of one piece on a page would share them. A synced league named `""` locks the menu with
  no "Imported from" line and a note that reads "Set by .". The way back from Yahoo is spent by
  the settings controls even where they offer no import (the planner's demo).

**The draft picker** (wave 11a)

- A rename or a follow made while the list is still being read again reads nothing more: the read
  under way stands (Angular's `reload()` does nothing while one is out), so a second rename shows
  its old name until the next read, and a board just followed can be missing from the list, Start
  then on the first followed board.
- A discard that answers while the list is being read again keeps the list from before the read,
  less its row: a name that read would have brought waits for the next one. One draft is
  "Discarding" at a time: the first of two overlapping discards to answer clears the other row's
  strip, and the kebab stays live on a row being discarded.
- A rename strip hides a discard question asked for the same draft, which shows, and takes the
  focus, once the strip goes. The rename error stays on screen while the name is typed again.
- `DRAFT_LEAGUE_SYNC_ENABLED` is the BFF's switch alone: the page reads no flag of it. The
  `restOfSeasonPreset` and `aiProjection` flags and the season's status decide the presets;
  characterization `draft-start.e2e.ts` pins each off.

**Draft Mode** (wave 11b)

- Removing a pick re-slots every pick left by the snake order, those before the removed one
  included, so a keeper ahead of it is handed to its slot's team; the removal's preview lists only
  the picks after it, named by slot rather than by the pick's own team. `isValidDraft` compares
  the order's set of team ids alone (an order naming a team twice is accepted, and that team picks
  twice a round), and throws on a saved board with no teams where one with no order is refused.
  `draft-snake-edges.spec.ts` pins each.
- After a new draft is saved, "Saving…" stays up until the page has moved to it. Back from
  Yahoo's consent to a board saved as following, the settings open and then close as the resumed
  follow starts. The settings' league check can answer after the settings have closed and still
  sets their notice. A finished board asks its league once per league per visit, a failed ask
  included.
- The Pick button shown while a pick is being changed has no `aria-label` naming the player
  (Draft has one, "Draft: <name>"). The tooltips on the tier strip, the tier chips and the stat
  chips sit on spans that take no focus. A player missing from the pool gets `pos--` and an empty
  name ("Draft: "). Dead CSS kept: `.feed-list`'s `list-style` on a div, `.feed-remove`'s font
  size from when it held a typed ×.
- Every row's pencil and × are named "Change pick" and "Remove pick", nothing saying whose pick:
  a screen reader's list of buttons cannot tell the rows apart.
- Two assertions of Angular's follow spec test nothing: `.sync-group` and `.sync-control` are no
  longer in either template. The React spec keeps them, as Angular's does.

**The projection editor and the new-projection page** (wave 10a)

- **Visible.** Create a copy on a followed projection's editor changes the address to the copy and
  leaves the follow on screen, read-only, with no rename: the router keeps the page for a route
  whose id alone changed, and the page reads its id and the rename once. The list's and the
  shared board's copies arrive from another page and open the copy. A fix in both apps is planned
  after wave 10a.
- Set a full 84-game season throws on a board whose scale settings have no `gp`
  (`projection-update.ts`, reading `scalableStats`), and the dialog stays open; every board the
  app creates has one.
- The scoring TOI cell's arrow keys do nothing, and a TOI typed from scratch is written back as
  `m:ss` on each key. The row's `::before` rules style nothing; an edited row's background loses
  to the stripes and the hover.
- The Stats menu's `.stats-menu app-decimals-menu` rule outweighs the decimals menu's own host
  rule. The full-season question is drawn by hand as an alertdialog, and Escape does nothing.
- The new-projection page shows its spinner on every read again; `?start=` is read once, on
  arrival; `.preview-card` and `.preview-note` style nothing (the preview's own stylesheet draws
  them). A free account's AI teaser that will not download stays on its spinner: Angular's rows
  read the failed resource's value, which throws, and its template stayed as last drawn.

**Rendering**

- `/premium` is prerendered but noindex, and carries the home page's title.
- Dates: no `LOCALE_ID` is provided, so Angular formats in `en-US`, and the `date` pipe in the
  browser's time zone. Player Scout's compare menu formats in `en-GB`; the Streamer Planner's
  schedule formats game days in UTC, with "today" in New York.
- Three pages call the generated client directly rather than a service: `role-changes`,
  `start-bench` and `streamer-planner`.

## Where React differs

What a React page does differently from the Angular page it replaced, by wave. Nothing here is
meant to be visible; an item a user can see is marked so and is Alexander's call.

**Wave 2 and 3: the shell, `/privacy`, `/terms`, `/refunds`**

- _Visible: a link to a section lands on it._ Opening `/terms#refunds` (or `/refunds`, which nginx
  sends there) in Angular ends at the top of the page: the browser scrolls to the section and
  Angular's bootstrap then draws the prerendered page again from nothing, which drops the scroll.
  React hydrates the page it was served and the reader stays on the section, as with scripts off
  in either app. Reproducing Angular's would be one `scrollTo(0, 0)` on hydration; recommended:
  keep React's.
- _Visible: the Draft menu works from the keyboard at desktop width._ In Angular, Enter on the
  header's "Draft" leaves the focus on the trigger and Escape does not close it; Base UI's menu
  moves into it and closes on Escape as the account menu does in both apps.
- The header is drawn from the first paint. Angular hides it until its first navigation ends
  (`router.url` reads `/`, the landing page's, until then), a blink on every page load.
- In-app navigation keeps the scroll position as Angular's router does (no `<ScrollRestoration>`),
  and Back and Forward restore it natively. From 1200 px on `/terms` to `/privacy` Angular lands
  on 1232 and React on 1200: Chrome's scroll anchoring moves Angular's page as it swaps the
  component.
- A menu opens on the press of the button (Base UI), not its release (CDK), and an item can be
  chosen by pressing on the trigger and releasing over it. Typeahead collects letters typed in
  quick succession (Base UI) where CDK starts again at each.
- Base UI's menu code loads with the first menu drawn, not with the page (the budget, above). Until
  it arrives the trigger is drawn as it will be; a click or an arrow on it opens the menu once it
  is in, and the focus carries over.
- Signing out goes to `/login` and lets the request that clears the refresh cookie finish behind,
  as Angular's did, when the form is a navigation within the app. When it is a page load to the
  other app, it waits for the BFF's answer, 2 s at most (`LOGOUT_WAIT_MS`, in
  `session-rules.ts`): the page load would cancel the request, and the form's page would sign back
  in from the cookie. Since wave 4 that is Angular's sign-out (`AuthService.logout`), on its way to
  React's `/login`; `auth.e2e.ts` signs out with the BFF answering 400 ms late.
- React's documents have no `<base href="/">`, so their own links to the icons and the logo are
  absolute (`/favicon.ico`, `/slapstat-logo.png`): the same addresses.
- The text of a prerendered legal page matches Angular's word for word (title, description,
  canonical, Open Graph and Twitter tags included). React writes a run of text and an inline
  value as separate text nodes, which Chrome lays out with sub-pixel offsets: the parity
  screenshots of `/terms` differ by a few anti-aliased pixels on three lines with links, and match
  exactly once the nodes are merged.
- Icons are `lucide-react`'s `<svg>`: the same paths and sizes, with its `lucide` class, a
  `stroke-width` attribute and `aria-hidden="true"`.
- A menu has none of CDK's classes, ids or `data-cdk-*` attributes (no stylesheet selects them), and
  sits in a portal at the end of `<body>` where CDK's sat in a popover. The trigger keeps CDK's
  `role="button"` and gains Base UI's generated `id`; the items keep their roles and ARIA; the
  menu, as CDK's, has no name.
- The tooltip (`app/shared/tooltip/`) was ported only as far as the staging banner used it. Wave
  5b brought it to the directive (below).

**Wave 4: the sign-in pages**

- _Visible: the prerendered `/register` stays on screen as it starts._ Angular, which does not
  hydrate, draws the page again from nothing and leaves the card blank until the page's chunk is
  in; React hydrates the card it was served. Text typed into it before then is kept and checked,
  where Angular emptied the boxes.
- Signing out from an Angular page waits for the BFF before the page load to React's `/login`
  (above): up to one round trip, signed out, on the page signed out of.
- `user_registered` is captured as before, after the session is stored, and the page load to
  Angular's `/home` follows at once: the event leaves with PostHog's unload send rather than with a
  later batch.
- The markup Angular's compiler leaves and nothing reads is not written: the `routerlink` and
  `queryparamshandling` attributes on links, the plain-text inputs on host elements
  (`<app-loading-indicator variant label>`, `<app-icon name>`), `class=""` on an input that was
  invalid, comment nodes, and the spaces at either end of a text. The `title` on
  `<app-auth-form>` is kept: a browser shows it (Quirks, above). The fields' `ng.form<N>` names
  count the account forms only, where Angular counts the feedback form too: nothing reads the
  number.
- The pages read `sessionStorage` through a guard, as React's session store does: where a browser
  refuses it, the forms work and Google's sign-in fails closed. Angular's `AuthService` cannot be
  built there.
- The prerendered `/register`'s head has the same tags with the same values as Angular's, in
  React Router's order, without `<base href="/">` and with the icon links absolute (above); its
  text is the same word for word.

**Wave 5a: `/admin`, `/feedback`, failed navigations**

- _Visible: the document's first page failing to load._ Angular leaves the reader on `/` with the
  header, nothing under it and the toast; React draws its error page at the address, with the same
  sentence. Neither can show the page; React has no empty tree to fall back on, and `/` is
  Angular's. Recommended: keep React's.
- React turns a failed in-app navigation back by navigating to the page shown, replacing its
  entry, as Angular puts the shown page's address back (`canceledNavigationResolution:
'replace'`). The shown page's loaders run again: its guard, which lets it through.
- A guard runs once the page's module has loaded, the loader being in it
  (`splitRouteModules: false`): a reader the admin guard turns away has downloaded the admin
  page's code, which Angular's guard, running before the component was fetched, spared them. The
  BFF guards every admin endpoint either way.
- The feedback form's fields have no `name`: Angular's Signal Forms writes
  `name="ng.form0.title"`, numbered by the forms made so far, which nothing reads.
- The admin page asks for the Premium members before its three Yahoo reads (a child's query starts
  first), and a list reload started while one runs (after a grant or an end) cancels it, where
  Angular sent both; the list shows the later answer either way.
- A button's text has no space at either end in the DOM, where Angular keeps one from the
  template's line breaks; the text drawn is the same.
- The feedback card holds an empty `<template>` between the sent view and the form, where
  Angular's `@if` keeps its anchor comment, so Tab after sending goes where Angular's does.
- A controlled field's `value` attribute (and a textarea's text) follows what is typed: React
  keeps the default value in step, where Angular sets only the property. Nothing resets a form.
- Following a link out of a moved page to an Angular page is a page load (the shell's links from
  `/admin`, Done from `/feedback` to `/draft`), so the next Tab starts at the top of the new page,
  where after Angular's in-app navigation it started from the link. It lasts until the page the
  link leads to moves as well.

**Wave 5b: `/home`, `/profile`, `/projections`, the overlay primitives**

- _Visible, on a crash only: sharing that fails to prepare._ When ranking the board throws, React
  says "Couldn't open sharing for this projection." and frees the Share item; Angular's RxJS
  rethrows the error outside the subscription, shows nothing, and leaves the item on "Opening"
  until the page is left. Recommended: keep React's.
- The popover is Base UI's: a press outside closes it on `pointerdown`, not on the click, and a
  right or middle click outside leaves it open. Tab out of the panel lands after the trigger, and
  Shift+Tab from its first control on the trigger (Base UI's focus guards, two `<span>`s beside
  the trigger while it is open); the rest of `<body>` gets `data-base-ui-inert`. The trigger
  gains `aria-controls`, an `id` and `data-*` attributes, and focus enters the panel a frame
  later. Where neither side fits, Base UI tries the other end too and shifts sideways only, so a
  panel too tall for the window can run off it where CDK pushes it in; it flips a pixel or two
  before the edge. It sits in a portal at z-index 1000, where CDK 22 uses the top layer.
- The tooltip's bubble is a Base UI `<div role="tooltip">` in a portal, not `<app-tooltip>`; by a
  side edge of the window it slides flush with the edge, where CDK falls back to lining it up with
  the trigger's end. The description container has an `id` and stays once empty; its messages are
  shared between triggers with the same text, as CDK's are, but are called
  `describedby-message-<n>`, and no trigger is marked `cdk-describedby-host`. What a screen
  reader announces is the same.
- The popover's and tooltip's code arrives with the first trigger drawn; the spreadsheet import's
  dialog and the share dialog with the first press, whose spinner covers the download. A chunk
  that fails to load is reported and answered as the press's own failure.
- Copying a follow opened Angular's editor with a page load carrying the rename in
  `history.state`, where Angular navigated within itself. Since wave 10a the editor is React's
  and the copy opens it within the app, the rename in the navigation's state.
- The profile is read in an effect after the first render, where Angular's `ngOnInit` ran before
  it: both show the loading state first.
- The spreadsheet import's columns are proposed again a task after the heading row changes (a
  native `change` listener), where Angular's handler re-renders in the same task.
- React writes no white-space text nodes around a control's text where Angular's templates keep
  them (`" Share "`, `"Share"`). Nothing shows it: side by side, the three pages, the share dialog
  and the crop dialog are pixel-identical to Angular's.
- Leaving the editor for a page React serves (My Projections, Home, the profile) with an edit its
  debounce still holds waits for that save's answer, up to 3 s, before the page load; Angular
  sent it from `ngOnDestroy` and moved on at once. A save takes a fraction of that, and only an
  edit made in the last 1.2 s holds the move at all.

**Wave 9: `/premium`, `/pricing`, `/account`**

- _Visible: the prerendered `/premium` stays on screen as it starts_, as `/register` does since
  wave 4: Angular, which does not hydrate, draws the page again from nothing and leaves it blank
  until the page's chunk is in.
- _Visible: the AI projection perk does not blink on a page load._ Angular's redraw starts from
  `FeatureService`, which says no AI projection until `/api/v1/features` answers, so the perk the
  prerendered page listed went away and came back; React keeps the build's answer until the
  browser's read lands. Where the two disagree, the browser's wins in both. Recommended: keep
  React's.
- The page's own plan read goes out before the shell's (a child's effect runs first), where
  Angular's shell asked first: the same two requests.
- The prerendered page's text is Angular's word for word, price included, with Premium for sale
  and with `PREMIUM_COMING_SOON`; its head has the same tags with the same values, in React
  Router's order, without `<base href="/">` and with the icon links absolute (wave 4). The build
  also writes `premium.data`, which nothing asks for (Working on the app).
- `/pricing/` and `/account/`, with the slash nginx's 301 does not match, are React's redirect: a
  blank frame on the way, where Angular drew its header. React's parser keeps what Angular's drops
  from a malformed query: `/pricing/?=x&checkout=success` lands on `/premium?=x&checkout=success`,
  where Angular's stopped at the empty key and landed on a bare `/premium`. Read from Angular's
  router rather than run: `?a?b=1` keeps `a?b`, a broken escape (`%E0`) lands on `/premium`
  where Angular went to `/`, and `/pricing//` lands on `/premium` where Angular showed its
  not-found page. `/pricing;x=1` is Angular's not-found page now, as for every route React
  serves.
- A page load keeps its address as it came: `/account?from=a+b` lands, through nginx's 301, on
  `/premium?from=a+b`, which Angular's router wrote again as it started (`?from=a%20b`). The
  query reads the same either way, and every page React serves does this.
- Angular's `*appPremium` directive is not ported: nothing uses it.
- White space and text nodes as in wave 5b; the module rules weigh one attribute less, and no
  global rule of `styles.css` sets a property they set on the same element.

**Wave 6a: `/whos-hot`, the table and league import pieces**

- _Visible, on a failed read only: the leaderboard says it could not load._ When the player pool
  or the measured lines fail, Angular's page reads the failed resource's `value()`, which throws
  (`ResourceValueError`) out of its template: the board stays on its spinner with no "Try
  again", and the error goes to the error handler. React shows "Couldn't load the leaderboard"
  with "Try again", as both apps do for a failed seasons or rosters read. Recommended: keep
  React's.
- The way back from Yahoo crosses a page load: the page Angular's landing page hands back is
  carried for 10 s (Working on the app). A load slower than that between Angular's page and
  React's start opens Who's Hot without its import dialog.
- Angular starts `whosHotEnabledGuard` and `authGuard` together and takes the first refusal, so
  with the page switched off it still starts the session restore; React runs them in order and
  restores nothing for a page it turns away. Both land on `/`.
- The 250 ms wait before a dragged range is asked for starts again on a new range, not on the
  same range built again (a league renamed mid-drag).
- A synced line whose stamp is no date leaves the time out where Angular's `date` pipe throws, and
  compact ISO stamps (`20260814T171200Z`) show no time where Angular formats one; the app writes
  extended ISO stamps only. The column menu reads a stat missing from the scale settings as
  unscaled where Angular throws; no caller passes one.
- The re-sort is faster: [Baselines](#baselines).
- Under the e2e suite's fixed clock (`fixedClock`), Angular's 250 ms wait never ends, since RxJS's
  `debounceTime` reads `Date.now`, and a new range is never asked for; React's timer runs. A spec
  that changes the range runs on the real clock, in both apps.
- White space and text nodes as in wave 5b. Where Angular's attribute let a rule outweigh a
  global one of `styles.css` (`.season-select`, `.toggle-switch`, the range's `.preset`, the
  board's name cell) or another rule of its own file (the board's cells under `:host`, the
  locked handle under `:active`), the module doubles the class.

**Wave 6b: `/role-changes`, `/team-power-rankings`, `/start-bench`, `/draft-analysis`**

- Angular starts a page's guards together and takes the first refusal; React runs them in order.
  A signed-out visitor sends no features read, and a page load that restores the session from the
  cookie reads the features after it, where Angular read both at once. Both land on the same page.
- A page switched off goes to `/`, Angular's, whose guard sends a signed-in reader on to `/home`,
  React's: two page loads where Angular navigated once. Characterization `switched-off.e2e.ts`
  pins where each lands. React Router matched `/` to the root route alone, ahead of the splat,
  so the catch-all never saw it and the redirect drew an empty page: `routes.ts` now hands `/` to
  Angular through an index route on the catch-all's module, as Who's Hot's build switch needed
  too.
- A link to the address already open (the header's, on its own page) runs the route's loader
  again in React Router's SPA mode: the session check and, on these three pages, another features
  read, which sends home a page switched off since. Angular's router ignores such a link. This
  holds for every React page with a loader; no `shouldRevalidate` turns it off (a PR of its own).
- Going back to a league, a choice or a day whose read has not answered yet joins that read, where
  Angular's resource sends it again: one request fewer, the same answer.
- `ErrorState` writes a title its page gives on `<app-error-state>`, as Angular's static `title="…"`
  does, so the browser shows it over the box. The React pages before this wave drew no such
  tooltip; they do now.
- White space and text nodes as in wave 5b. Where Angular's attribute let a rule outweigh one of
  `styles.css` or of its own file, the module doubles the class: Role Changes' `.num` and select
  corners, the pill corners of Team Power Rankings' `.kind`, the league table's `.lp-mode` and
  Draft Analysis's `.segmented button`, three of the league table's rules, and Start/Bench's
  `.logo`.

**Wave 7: `/player-scout`, `/fa-scout`**

- _Visible, keyboard only: the compare menu reopened after a month was turned and the menu
  closed with Escape (or a click outside, or Tab)._ Angular's pill opens the panel on the month
  left showing and only then starts over, so the day picked is not drawn when the focus is
  placed: Preseason takes it, and the month's live name changes under it. React opens on the
  picked day's month and focuses that day, as a first opening does in both. Recommended: keep
  React's (`compare-menu.spec.tsx` pins it).
- _Visible, on hover only: the tip of a disabled control._ React's tooltip showed none on a
  disabled button, select or input before this wave (React calls no `onMouseEnter` there); it
  listens for the browser's own hover now, as Angular's directive does, on every React page:
  "Previous page" on a first page, the Lineup select's "No lineup page could be read today".
- The guards run in order, a link to the page already open runs them again, and a page switched
  off goes through Angular's `/`, as wave 6b's pages do.
- `/fa-scout` is a React route that sends the reader on to `/player-scout` in its loader, the
  query written as Angular's router writes it and the fragment kept, replacing the entry where
  the document was opened there, as Angular's relative `redirectTo` does.
- The page's Yahoo league picker starts after the first paint (an effect), where Angular's
  constructor started it before the first check: the connection is asked a frame later.
- Going back to a day or a league whose read has not answered yet joins that read, as on wave
  6b's pages.
- The league field is wave 6b's: a click on the tab already open tells the page, which sets the
  platform it holds (Angular's `model` set to itself emits nothing), and the field has no state of
  its own for a page that binds it one way; no page does.
- The compare menu and the depth chip are Base UI popovers, with wave 5b's differences (Tab out of
  the panel lands after the trigger, focus enters a frame later, the trigger's `aria-controls`).
- `usePlannerLayout` adds a listener per component that reads it, where Angular's
  `PLANNER_LAYOUT` had one for the app. A roster row that is not the drop carries `class=""`,
  where Angular writes no attribute.
- White space and text nodes as in wave 5b, except where the parity screenshots caught them: the
  table's headings and the list's count are written with Angular's edge spaces. Where Angular's
  attribute let a rule outweigh one of `styles.css` or the shared table's, the module doubles the
  class: the page's `.pill`, `.segment`, `.mover`, `.pager-button` and `.drop-logo`, three of the
  scout table's rules, the compare menu's and depth chip's pills and days, and the drop chip's
  corners.

**Wave 8: `/streamer-planner`, the league settings pieces**

- The date fields and the demo's slider are read on the browser's `change`, as Angular's
  `(change)`: React's `onChange` is `input`, which a date field sends on each digit of a typed
  year and would have started a new stretch (four reads, the unticked nights ticked again) on a
  half-typed date. `streamer-planner.spec.tsx` holds both.
- A points league's "rank by" choices are the same empty list each time, as Angular's computed
  reads only the scoring type there: a new one sent the demo's list back to page 1 on every
  change of its points.
- The picker of Yahoo leagues starts in an effect, after the first paint, where Angular's
  constructor started it before: both draw "checking" first, and the connection is asked before
  the weeks in both.
- Going back to a league whose read has not answered yet joins that read, as in wave 6b, where
  Angular's resource sends it again; nights picked again are read again (Quirks kept for parity).
- White space and text nodes as in wave 5b. Where Angular's attribute let a rule outweigh one of
  `styles.css` or of its own file, the module doubles the class: the page's `.pill` (and
  `.pill--active` after it), `.view` (and its phone rule), `.page-size-select`, the roster's
  `.night`, and the settings pieces' `.segmented button`. The free agents read wave 7's shared
  table stylesheet (`app/shared/free-agents-table/`), which now doubles the headings' grey (only
  the colour, so the scout table's `vertical-align` still wins) and `.drop-games`' focus ring:
  Player Scout's `#` heading, grey like Angular's now, changes with it.
  The page's `.card-title app-icon` is `.card-title > app-icon`, Angular's reach: the help tip's
  icon in the team schedules' heading is the tip's, not the page's.
- The free agents' re-sort: [Baselines](#baselines).
- The planner holds a failed read's error with the shared `useHeldError`
  (`shared/held-error.ts`), which lets it go as soon as other params are asked for:
  going back to a failed league or nights before the other read answers shows the new read, as
  Angular's resource does.

**Wave 11a: `/draft`**

- A discard that answers while the list is in its error state, or being tried again after one,
  shows the last list read less the row. Angular's `update` reads the resource's value, which
  throws in the error state (reported, the page left on the error) and is the empty default while
  the retry runs (an empty page, the retry dropped). Only a rename whose re-read fails while a
  delete is still out gets there.
- A retry after a failed first load draws its spinner a timer tick after the press, where Angular
  drew it in the same check: TanStack tells its observers on a timer.
- The season's status is read once for the app under the key Team Power Rankings reads
  (`app/projections/rest-of-season.ts`), a failure kept, as Angular's root `RestOfSeasonService`.
- White space and text nodes as in wave 5b: the edge spaces are kept where they show (the draft's
  and a board's meta line, "No projections yet. " before its link, "Create a new projection"),
  dropped inside flex buttons and the Premium badge. The module doubles `.draft-open` and `.kind`
  for their corners, which `button:focus-visible` in `styles.css` would otherwise round smaller
  on focus.
- The page's links to Draft Mode, the editor and the new-projection page are page loads into
  Angular until waves 10a and 11b. Characterization `failed-navigation.e2e.ts` and
  `stale-build.e2e.ts` needed an Angular page linking to another one and used this page's
  "Create a new projection": they now use the editor's Draft Mode link, which 10a or 11b moves on.

**Wave 11b: Draft Mode, `/drafts/:id/summary`**

- The page is a model outside React ([Working on the app](#working-on-the-app)): its signals are
  written and read synchronously, as Angular's are, and drawn once per write. React draws the page
  once before its effects run, where Angular ran them before its first check; nothing extra is
  drawn by it (the only branch an effect opens needs a league answer, none of which has come).
- The three addresses are children of one layout route that draws the page, so React Router's
  manifest lists the page's imports once. The page is made anew whenever the path changes, which
  is Angular's behaviour across the three routes (a created draft moving to `/drafts/:id`); between
  two addresses of one route, which only Back and Forward reach, Angular keeps the component and
  goes on showing the first draft, where React opens the second.
- Leaving drops the replies still out and stops following, as `takeUntilDestroyed` does; no
  request is aborted, as Angular's `from(promise)` aborts none. The 5 s poll is a timeout and an
  interval in place of RxJS's `timer` and `exhaustMap`: the first ask 5 s after following starts,
  a turn skipped while the tab is hidden, an ask at once when it comes back into view and 5 s
  from there, never a second ask while one is out (`draft-mode-follow.spec.tsx`, characterization
  `draft-follow.e2e.ts`, with following switched off at the BFF too).
- A failed read of the drafts for the proposed name goes to Sentry through `reporter.report`;
  Angular's subscription has no `error` callback, so RxJS rethrows it, and Sentry's global handler
  reports it.
- The follow status line is two keyed paragraphs, as Angular's `@if`/`@else if` makes each anew.
- Leaving for a page Angular still serves (the editor until wave 10a, `/s/:token` until 10b, `/`) is a page
  load, which cancels a save still on its way; Draft Mode registers nothing with
  `beforeLeavingForAngular`, which holds the move for the editor's save since wave 10a. Angular's Draft Mode loses the same save on its
  way to any React page, `/draft` included since wave 11a; React's keeps it on every React page.
- `/drafts/:id/summary` is a loader redirect, as `/fa-scout` is: query and fragment kept, the
  entry replaced where the document was opened there.
- Draft Settings' drag (dnd-kit): the drag starts after 5 px in any direction, where CDK adds the
  x and y distances; the preview sits in `<body>` at z-index 1000; the order changes as the
  pointer is let go, where CDK's waits out its 200 ms drop animation (Save pressed inside it sends
  the new order, not the old), over the nearest row when the pointer is in a gap; the auto-scroll
  speed is dnd-kit's; a click right after a drop is swallowed for 50 ms; Escape, a resize of the
  window or the tab hidden cancel a drag CDK would carry on (Escape closes the settings in both);
  the handle's context menu is held back while it is pressed. dnd-kit adds two hidden `<div>`s to
  `<body>` (its description and live region, its announcements off), and the list has none of
  CDK's `cdk-drag` classes nor its `cdk-drop-list-N` id. The handle gives up its focus as a drag
  starts, as CDK's row taken out to the page's end does. With the settings scrolled to their end,
  CDK scrolls them back a row as a drag starts (the list is a row shorter for a moment while CDK
  swaps the row for its placeholder, and the scroll is held to it); dnd-kit leaves them where
  they are.
- Draft Settings draws its sync line, the teams select and, in the available list, Pick and Draft
  keyed apart, as Angular's `@if`/`@else` makes each anew: one reused would keep its focus, fade
  between its two looks and rewrite a live region in place. "You" pressed on a seat ahead of the
  user's team gives the focus back to the button pressed when the browser drops it: Angular's
  list moves only the user's row, React's the rows between as well. A league import's notice in
  the page and the settings' own state can be drawn a frame apart, where Angular draws them in one
  check. The locked teams select's one option has no `selected` attribute.
- Draft Settings' goalie minimum, in both apps: it sets a whole number from 0 to 84 as it is
  typed and holds anything else as typed until the box is left, when it is rounded and held to
  the season (`src/app/shared/whole-number-field.ts`, as League setup's since #1321). It was
  clamped on every key, so "85" showed "84" before it was finished.
- White space and text nodes as in wave 5b: no edge spaces inside flex boxes (" Cancel ",
  " Draft "); "Up next: X" runs into "· you" with no space between, as Angular's template has it.
  A run of text with values in it is written as one text node where Angular writes one (a round's
  heading, the tier strip, the synced tag, the live line, the dialogs' sentences): written as
  several, Chrome laid them out a sub-pixel apart and the parity screenshots differed.
- The panels' Show stats and Rows are controlled, and the page always takes what they send. The
  modules double `.btn-remove`, `.filter-chip`, `.row-draft` and `.show-more` where a global rule
  of the same weight would win, and the settings' `.draft-setup h2` is `.draft-setup > h2`,
  Angular's reach. `<app-player-avatar>` carries its module's class beside Angular's.
- `/draft`'s links to Draft Mode are navigations within React now. Characterization
  `failed-navigation.e2e.ts` and `stale-build.e2e.ts` reach Angular through the not-found page's
  link to `/`, signed out (agreed with wave 10a, which moves the editor's Draft Mode link).

**Wave 10a: `/projections/new`, `/projections/:id`, `/projections/:board/draft`**

- The editor's table arithmetic (rounding, scoring, sorting, filtering, ranks, tiers) is one
  framework-free class, `ProjectionsTableRows`
  (`src/app/draft-projection/player-projections-table/projections-table-rows.ts`), which
  Angular's table calls too. The table's two-way bindings are a value and an `on…Change` each; its
  rows reach the page through `onPlayerProjectionsChange`, and the full-season action through a
  `handle` ref, where Angular's page read the table through `viewChild`.
- The page's document state is one value, written through `updateDoc`, which the save code reads
  straight after, as Angular's code reads a signal it has just set.
- A save still on its way when the page unmounts in-app is not cancelled: its answer is ignored and
  the republish of a shared projection behind it is not sent. Angular's `takeUntilDestroyed`
  unsubscribed, aborting the request. The save on the way out is sent and kept in both.
- Leaving for Angular's page with a save waiting: the catch-all waits for it, and `AppLink`
  routes a plain press on a link to Angular through the router while the editor has registered
  work, so the toasts go along too. A press that opens another tab is the browser's.
- An Angular page's navigation state was to reach a React page (`servedByReact`), so that the
  shared board's copy opened React's editor with its rename waiting. It did not arrive; the board
  being React's as well mends it (wave 10b).
- The players read is a TanStack query (`gcTime: 0`); while it is failing the page shows its
  loading state until it has moved to the list, where Angular's template threw reading the
  failed resource and kept what it had drawn, the same loading state. The rookie and injury reads
  are queries too, a failure read as "unknown".
- The table's column menus follow every write of the real columns, an undo that takes back a tick
  within the frame the tick waited for included, as Angular's linked signals do: the state counts
  the writes, since a write that ends on the same object changes nothing React can see.
- A board picked on the new-projection page is downloaded once for the preview and the create
  (`BoardCache`, one per page), where Angular's asked twice. A failed AI teaser seed keeps the
  spinner, as Angular's did, without the error Angular's template threw and reported. The
  preview's `reload()` has no caller and is not ported.
- `/projections/:board/draft` is a loader redirect to `/draft/new/board/:board`, as
  `/drafts/:id/summary` is: query and fragment kept, the entry replaced where the document was
  opened there. Angular's route is a `servedByReact` stub.
- The list's copy of a follow opens the editor within the app (`navigate(…, { state })`);
  `loadWithState` is gone, nothing Angular reads `history.state` any more.

**Wave 10b: `/s/:token`**

- **Create copy opens the editor on its rename again.** With the board Angular's and the editor
  React's (master after wave 10a), it did not: `servedByReact` added the entry with the state and
  reloaded, and Angular's router, whose navigation was cancelled, then wrote its own state over that
  entry before the page was gone, so the editor opened with none. Within React the state goes with
  the navigation. `shared-board.e2e.ts` holds it; its two rename assertions are the only ones that
  fail on Angular's build from before the wave.
- The page is two hooks and a table: `useBoardPresses(token)` (what asks the server),
  `useSharedBoard(board)` (how the reader has arranged it) and `SharedBoardTable`, a component of
  its own so that scrolling draws the table again and nothing around it.
- What does not depend on a framework moved out of Angular's component and service, which call it
  too: `shared-board-rows.ts` (rows, filters, order, steps) and `pending-press.ts`, whose storage
  key and shape are unchanged, so a press made before a deploy is picked up after it.
- The press picked back up is read while rendering (`peek`) and taken in a layout effect, once in
  strict mode too, where Angular takes it in its constructor.
- Follow and Unfollow are keyed apart, as Angular's `@if` draws two buttons: the one pressed goes,
  and Tab carries on from the other.
- `PlayerRow` takes an `ariaRowIndex`, which Angular's page binds on the row's host.
- The mock BFF gave a copy the link it came from, which only a follow carries, so a copy opened
  read-only in a run; it no longer does.

## Baselines

Taken on `master` at 1706d0f, 2026-12-18, before any wave.

**Bundle.** `npm run build` with CI's placeholders: initial total **503.09 kB** raw, **149.60 kB**
gzipped (its nine files one by one, Node's default level; `ng build` estimates 132.64 kB
transferred), so 3.36 bytes of it on disk download as one. The 500 kB warning budget is already
exceeded by 3.09 kB. Per route, the lazy chunks
a cold visit loads beyond the initial bundle, from
`npx ng build --stats-json --output-path=dist/stats-build` and
`node e2e/web/route-chunks.ts dist/stats-build/browser-stats.json` (raw kB; a chunk two routes
share counts in each):

| Route                                    | Angular component                            | Lazy kB |
| ---------------------------------------- | -------------------------------------------- | ------: |
| `/` (classic landing, the default)       | `landing/classic-landing/classic-landing.ts` |  204.74 |
| `/` (new landing, `NEW_LANDING_ENABLED`) | `landing/landing.ts`                         |  241.27 |
| `/home`                                  | `home/home.ts`                               |   79.93 |
| `/draft`                                 | `draft-start/draft-start.ts`                 |   53.35 |
| `/draft/new/…`, `/drafts/:id`            | `draft-mode/draft-mode.ts`                   |  287.67 |
| `/team-power-rankings`                   | `team-power-rankings/team-power-rankings.ts` |  101.31 |
| `/draft-analysis`                        | `draft-analysis/draft-analysis.ts`           |   34.85 |
| `/projections`                           | `projection-list/projection-list.ts`         |   66.08 |
| `/projections/new`                       | `projection-create/projection-create.ts`     |  238.69 |
| `/projections/:id`                       | `draft-projection/draft-projection.ts`       |  275.60 |
| `/s/:token`                              | `shared-projection/shared-projection.ts`     |  145.13 |
| `/whos-hot`                              | `whos-hot/whos-hot.ts`                       |  171.25 |
| `/streamer-planner`                      | `streamer-planner/streamer-planner.ts`       |  238.84 |
| `/player-scout`                          | `player-scout/player-scout.ts`               |  206.99 |
| `/role-changes`                          | `role-changes/role-changes.ts`               |   30.59 |
| `/start-bench`                           | `start-bench/start-bench.ts`                 |  103.40 |
| `/admin`                                 | `admin/admin.ts`                             |   33.21 |
| `/privacy`                               | `privacy/privacy.ts`                         |    9.84 |
| `/terms`                                 | `terms/terms.ts`                             |    7.41 |
| `/premium`                               | `premium/premium.ts`                         |   18.98 |
| `/feedback`                              | `feedback/feedback.ts`                       |   71.14 |
| `/profile`                               | `profile/profile.ts`                         |   24.82 |
| `/login`                                 | `auth/login/login.ts`                        |   82.56 |
| `/register`                              | `auth/register/register.ts`                  |   82.91 |
| `/auth/google/callback`                  | `auth/google-callback/google-callback.ts`    |    5.65 |
| `/forgot-password`                       | `auth/forgot-password/forgot-password.ts`    |   68.18 |
| `/reset-password`                        | `auth/reset-password/reset-password.ts`      |   72.74 |
| `/verify-email`                          | `auth/verify-email/verify-email.ts`          |    6.10 |
| `**`                                     | `not-found/not-found.ts`                     |    0.92 |

Beside these the app loads `@sentry/browser` (430.62 kB) and `posthog-js` (335.48 kB) as lazy
chunks of their own, not counted above.

**The budget.** A React page opened on a route may load no more before it shows than Angular's
page for that route did: the initial total above plus the route's row (`/admin` 536.30 kB, `/login`
585.65 kB). A route Angular had no page for, a redirect such as `/refunds` or the catch-all that
leaves for Angular, is held to the 503.09 kB alone. `npm run check:react-budget` counts the SPA page
(`index.html`) once for every route it opens on, a prerendered page for its own route, and keeps
the figures in `ANGULAR_ROUTE_CHUNKS` (`scripts/check-react-budget.ts`), which its spec holds to
this table. The figures are fixed, not read from the build: what the two apps share must not make
room for React. Every file counts its bytes on disk, as `ng build` counts its initial total,
except React Router's manifest, which counts its weight (the manifest's weight, below).
Every React page loads the manifest, with each route's module, imports and stylesheets in it: with
`ssr: false` there is no server to answer lazy route discovery's `/__manifest` (React Router 8.5
refuses `routeDiscovery: { mode: 'lazy' }` beside `ssr: false`), so it carries every route, about
0.4 to 2.4 kB each, more for a page with more modules and stylesheets. It was 5.55 kB after wave 5a
and 11.60 kB with wave 4's six routes, which is what took the SPA page opened on `/admin` from
502.64 to 509.81 kB, over a flat ceiling of 503.09 kB that waves 1 to 5a held every page to.

**After wave 1** (#1298), the same build: Angular's initial total is 503.71 kB raw. The request
rules both apps share became a 585-byte chunk of their own, and the analytics chunk carries the
shared consent listeners (+0.57 kB) while `main` lost 0.53 kB. React's page, the SPA page every
React route opens on until its own is prerendered, loads 399.84 kB raw before it shows (React,
React DOM, React Router, the root and the catch-all). `npm run check:react-budget` then held every
React page to the 503.09 kB above, not to Angular's total in the same build, so what the two apps
share never makes room for React.

**After wave 5a**, the same build: React's SPA page loads 421.20 kB raw before any route's
modules. Opened on `/admin` it loads 502.64 kB before it shows (the page 20.8 kB, TanStack Query's
`useQuery` 8.0 kB, its stylesheet 6.7 kB, the shell), 0.45 kB under the flat ceiling, where
Angular's loaded 536.30 (its initial total and the page's 33.21 kB chunk); on `/feedback`
474.60 kB against Angular's 574.23. `/privacy` and `/terms`, prerendered, load 474.72 and 472.16 kB. The budget
counts a prerendered page with its own route only, since that is the one it is served for; until
this wave it added the heaviest route of the app to each, which no route was heavy enough to show.

**After wave 4**, the same build: React's SPA page loads 428.42 kB raw before any route's modules,
7.2 kB more than after wave 5a: React Router's manifest went from 5.55 to 11.60 kB with the six
account routes, and the `Accept` middleware added 0.95 kB. Before each page shows, against
Angular's page for the same route: `/login` 491.54 kB (585.65), `/register` prerendered 491.93 kB
(586.00), `/forgot-password` 482.02 kB (571.27), `/reset-password` 484.94 kB (575.83),
`/verify-email` 479.69 kB (509.19), `/auth/google/callback` 479.19 kB (508.74). Each page's own
modules beyond the shell come to 7 to 20 kB, where Angular's lazy chunks for them were 5.65 to
82.91 kB. `/admin` now loads 509.81 kB (536.30).

**After wave 9**, the same build: React Router's manifest went from 15.83 to 18.32 kB with the
three routes. `/premium`, prerendered, loads 499.84 kB before it shows, against Angular's 522.07
(its initial total and the page's 18.98 kB chunk); `/pricing` and `/account`, which only redirect,
load the SPA page, 436.92 kB, against the flat 503.09.

**After wave 6a**, the same build: React Router's manifest went from 18.32 to 20.48 kB with the
route. `/whos-hot` loads 621.77 kB before it shows, against Angular's 674.34 (its initial total
and the page's 171.25 kB chunk).

**After wave 6b**, the same build: React Router's manifest went from 20.48 to 28.86 kB with the
four routes, whose entries are 1.4 to 2.1 kB each, and the index route that hands `/` to Angular
(0.56 kB). Before each page shows, against Angular's page for the same route (its initial total
and the page's chunk): `/role-changes` 524.35 kB (533.68), `/team-power-rankings` 575.59 kB
(604.40), `/start-bench` 572.09 kB (606.49), `/draft-analysis` 534.05 kB (537.94), and `/whos-hot`
now 632.18 kB (674.34). Every page pays for every route in the manifest: `/draft-analysis` has
3.89 kB left and `/admin` 4.19 kB, about two more routes' entries.

**After wave 7**, the same build: React Router's manifest went from 28.86 to 31.66 kB with the
two routes. `/player-scout` loads 669.83 kB before it shows, against Angular's 710.08 (its initial
total and the page's 206.99 kB chunk); `/fa-scout`, which only redirects, loads the SPA page,
451.58 kB, against the flat 503.09. `/draft-analysis` now has 1.04 kB left and `/admin` 1.34 kB:
the next route's entry tips one of them over.

**The manifest's weight.** Bytes on disk stand for the two costs code has before a page shows:
its download, and its parse and compile. The manifest has a third of each per byte. It is one
object literal with no function to compile, which V8 parses at 6 to 10 µs per kB against 22 to
35 µs for the app's chunks (Node 24, `vm.SourceTextModule`, before any function compiles), and it
writes the same chunk addresses once per route, so it gzips about 10 to 1 where code gzips 3.36
to 1. Counted on disk it weighed three times what it costs. `check:react-budget` counts it as the
code that downloads in as many bytes: its gzipped size times 503.09 over 149.60 (`manifestWeight`,
with `CEILING_GZIPPED`, which the spec holds to Bundle above). An incompressible manifest would
count for 3.36 times its bytes, so this is no discount; the check prints the manifest on disk,
gzipped and as counted. Coolify's Traefik middleware (`gzip`) may answer with brotli or zstd;
counted against the same files compressed the same way, the 31.66 kB of wave 7 weighs 10.27 kB
with brotli, 11.04 with zstd and 10.31 with gzip.

Measured on `master` at 5262a07 (wave 7), the build unchanged: the manifest is 31.66 kB on disk,
3.07 kB gzipped, counted as **10.31 kB**, so every page counts 21.35 kB less: `/draft-analysis`
515.55 kB (537.94, 22.39 left), `/admin` 513.61 (536.30, 22.69), `/verify-email` 481.89 (509.19,
27.30), `/auth/google/callback` 481.39 (508.74, 27.35). With every route of `route-owners.json`
on React (10 page routes, each modelled on `/whos-hot`'s entry, 2 redirects, and up to 24 more
shared chunks in each page's list as the code splits further), the manifest comes to 55 to 81 kB
on disk, 4.6 to 5.4 kB gzipped, counted as 15.6 to 18.2 kB: `/draft-analysis` keeps 14.5 to
17.1 kB, `/admin` 14.8 to 17.4, and no page less. Counted on disk, nine to fourteen of today's
pages would end over, by up to 48 kB.

Compressed, React's pages compare worse than their bytes on disk say. The same build gzipped file
by file, against Angular's initial 149.60 kB plus each route's lazy chunks gzipped: ten React
pages load more over the wire than Angular's did (`/admin` 168.48 against 159.83 kB,
`/draft-analysis` 170.95 against 162.69, and `/profile`, `/role-changes`, `/verify-email`,
`/auth/google/callback`, `/premium`, `/privacy`, `/terms` and `/team-power-rankings` 2.1 to 6.7 kB
over). React's shared code gzips 3.2 to 1 where Angular's did 3.36, and a small page carries all
of it. The budget stays in bytes on disk, which `ng build` and the Baselines use; holding pages to
compressed bytes would be a call of its own.

**Player Scout's re-sort (wave 7).** `npm run e2e:perf` (`e2e/perf/player-scout-sort.e2e.ts`):
signed in with a synced league, whose players set to all on the 1,000-skater fixture, from a
press on the GP and Player sorts in turn to the first row changed and painted. Six rounds of 40
(after 5 warm-up) per app, alternating the two builds on one machine, Angular's (master e7dc970)
first in four: Angular's median **13.3, 14.0, 12.7, 13.1, 15.5 and 12.7 ms**, p95 **14.7, 18.9,
15.0, 18.7, 23.1 and 18.0 ms**; React's median **13.9, 17.4, 14.5, 12.5, 13.3 and 12.2 ms**, p95
**26.8, 32.4, 26.6, 13.6, 17.9 and 13.9 ms**. The same within the machine's noise: one frame,
React's slow tail in the first three rounds and not after.

**Who's Hot's re-sort (wave 6a).** `npm run e2e:perf` (`e2e/perf/whos-hot-sort.e2e.ts`): signed
in with a synced league on the 1,000-skater fixture (700 measured skaters and 80 goalies on the
board), from a press on a column's sort, Hits and Goals in turn, to the first row changed and
painted. Three rounds of 40 (after 5 warm-up) per app, alternating the two builds on one machine:
Angular's (master 145904b) median **38.2, 36.4 and 36.0 ms**, p95 **51.9, 41.3 and 43.7 ms**;
React's median **27.9, 28.3 and 28.3 ms**, p95 **38.7, 38.8 and 36.0 ms**. Sorting by any column
gives both apps the same row order.

**After wave 8**, the same build: React Router's manifest went from 31.66 to 34.47 kB on disk,
3.27 kB gzipped, counted as 10.99 kB (10.31 after wave 7). The planner's entry is 2.48 kB, most of
it the list of the 42 chunks the page imports. `/streamer-planner` loads 670.09 kB before it
shows, against Angular's 741.93 (its initial total and the page's chunk). `/draft-analysis` has
21.71 kB left and `/admin` 22.02 kB. Counted on disk, as before #1314, both would have ended over,
by 1.77 and 1.46 kB.

**After wave 11a**, the same build: React Router's manifest went from 34.47 to 36.56 kB on disk,
3.44 kB gzipped, counted as 11.55 kB. `/draft` loads 525.77 kB before it shows, against Angular's
556.44 (its initial total and the page's 53.35 kB chunk). `/draft-analysis` has 21.16 kB left and
`/admin` 21.46 kB.

**After wave 11b**, the same build: React Router's manifest went from 36.56 to 41.20 kB on disk,
3.83 kB gzipped, counted as 12.86 kB; Draft Mode's three addresses are one layout route, so its
imports are listed once. `/draft/new/preset/:preset`, `/draft/new/board/:board` and `/drafts/:id`
each load 708.67 kB before the page shows, against Angular's 790.76 (its initial total and the
page's chunk); `/drafts/:id/summary`, which only redirects, loads the SPA page, 432.80 kB, against
the flat 503.09. `/draft-analysis` has 19.84 kB left and `/admin` 20.15 kB.

**The Streamer Planner's re-sort (wave 8).** `npm run e2e:perf`
(`e2e/perf/streamer-planner-sort.e2e.ts`): signed in with a league remembered, on the mock's
pool of about 650 free agents over the rest of the week, from a press on a column's sort, TOI and
Player in turn, to the first row changed and painted, as wave 6a measures. Three rounds of 40
(after 5 warm-up) per app, alternating the two builds on one machine: Angular's (master
e7dc970) median **19.8, 19.2 and 19.1 ms**, p95 **23.2, 25.4 and 26.7 ms**; React's median
**28.5, 28.1 and 28.5 ms**, p95 **33.3, 34.2 and 34.0 ms**. The work is the same: in a trace,
press to committed rows takes 9 to 10 ms in both and layout and paint take no longer in React.
The gap is a frame: Angular's scheduler asks for an animation frame as the press lands, so the
frame is due when its work ends, where React asks for none before its commit, and a press made
by `click()` changes no style before then, so React's paint waits for the next vsync. With a
frame asked for at the press in both (a `requestAnimationFrame` before `click()`), React's
median is 33.7 and 29.0 ms against Angular's 35.4 and 30.8. A real press usually has a frame on
its way already (the hover and `:active` styles); Playwright's mouse was too noisy to show it.

**Table performance (wave 10a).** `npm run e2e:perf`: on the projection editor with the
1,000-skater and 100-goalie fixture, from a stat-weight change (Points per Hits, 8 and back to
0.33) to the re-sorted table painted, measured in the page with `performance.mark` and `measure`.
Four runs of 40 measurements (after 5 warm-up) on one Windows machine (16 logical cores, headless
Chromium from Playwright 1.64.1), three on 6a327d1 and one on 1706d0f (the two commits between
touch neither the editor nor its table): median **239.5, 251.0, 238.9 and 259.3 ms**, p95
**261.8, 375.3, 325.7 and 338.5 ms**. The figure is per machine and moves with the machine's load:
compare React's with Angular's taken on the same machine, the same day, alternating the two
builds.

After the move, the same spec times an edit as well: a number typed into the top row's first
scoring cell, to that row's total changed and painted. Three alternating rounds of 40 on one
machine, under other agents' load (medians, ms):

| Build                                                        | Re-sort         | Edit            |
| ------------------------------------------------------------ | --------------- | --------------- |
| Angular (`origin/master`)                                    | 387 / 356 / 370 | 124 / 122 / 85  |
| React as shipped                                             | 387 / 410 / 362 | 96 / 127 / 119  |
| React before the row's comparator                            | 392 / 431 / 348 | 162 / 166 / 151 |
| React with `Tooltip` drawing its child alone (measured only) | 299 / 329 / 275 | 141 / 159 / 136 |

The re-sort is level. Without its tooltips React's would take about a quarter less, so their
instances cost it 75–100 ms. The edit was about 45 ms behind Angular while every row drew again
for the scores `ProjectionsTableRows` works out afresh; the tooltips were about 15 ms of that.
`PlayerRow` now compares the score and the tier chip by the figures it draws, and the edit is
level.

**Draft Mode's available list (wave 11b).** `npm run e2e:perf`
(`e2e/perf/draft-available-filter.e2e.ts`): signed in with a synced league, on the mock's draft
under way (the 1,000-skater pool less its 96 picks) with every row shown and their stats on, from
a press on the C and All chips in turn to the first row changed and painted, each reported on its
own. Three rounds of 20 presses each way (after 5 warm-up) per app, alternating the two builds on
one machine, Angular's (master b9c5730) first. To C: Angular's median **49.0, 51.3 and 49.0 ms**,
p95 **67.2, 70.3 and 56.4 ms**; React's median **59.6, 58.2 and 63.1 ms**, p95 **97.4, 76.9 and
96.2 ms**. To All, every row drawn: Angular's median **272.2, 303.2 and 277.7 ms**, p95 **324.1,
380.4 and 338.6 ms**; React's median **273.2, 281.6 and 279.1 ms**, p95 **336.0, 333.6 and
380.2 ms**. Drawn inline in the list's `map`, React's press to C took 84 to 113 ms: every row it
kept was drawn again, with its eight tooltips. Each row is now a memoized `AvailableRow`, so a
press draws only the rows it adds; the 10 ms still between the two to C is not traced. The league
table (`LeagueProjectionTable`) is not on Draft Mode's pages: Team Power Rankings draws it
(wave 6b).

**The tooltip at rest (after wave 11b).** Much of that 10 ms was the tooltips. Each set its
trigger as state on mount, so it was drawn twice. Each also wrote its description through a portal
of its own (3,315 of them on that page) and held two effects and two subscriptions while closed.
Each now does what the directive does: one render, its listeners and a description shared per text
(51 on that page), from the trigger's ref callback.

Measured on master 319f7a13's build against the branch's, with Angular's (7b06e580) alongside, on
one machine busier than wave 11b's. Its Angular figures to C ran 58 to 74 ms, against 49 to 51
then.

- `npm run e2e:perf`'s Draft Mode test, 12 runs per React build and 6 of Angular's, alternating.
  The median of the runs' medians:
  - to C: React **81.4 ms before, 73.2 after**, Angular 70.4;
  - to All: React **378.9 before, 327.3 after**, Angular 376.5.
- The same presses, 80 each way per build over four rounds in a rotating order, also read as the
  renderer process's CPU time (CDP `SystemInfo.getProcessInfo`), which other processes inflate
  less:
  - to C: wall median **71.9 → 64.4 ms**, CPU mean **116.9 → 99.3 ms**; Angular 57.7 and 90.2;
  - to All: wall median **351.9 → 311.3 ms**, CPU mean **513.0 → 398.7 ms**; Angular 315.5 and
    423.4.

  The after build's CPU was lower in every round.

Who's Hot's re-sort draws 15 described triggers and moves them rather than drawing them anew. Over
three rounds of 40, alternating, its median went 30.0, 47.0 and 42.1 ms before and 28.7, 43.7 and
43.4 after: no change outside the noise.
