import { type RouteConfig, index, layout, route } from '@react-router/dev/routes';

// Each route here is owned by React in route-owners.json too, or nginx never sends its URL to
// React; routes.spec.ts fails when the two disagree.
export default [
  // What Angular's root component draws around its router outlet, around each of React's pages.
  layout('shell/shell.tsx', [
    index('routes/landing/landing.tsx'),
    route('privacy', 'routes/privacy/privacy.tsx'),
    route('terms', 'routes/terms/terms.tsx'),
    // The account pages sit in app/auth/, as Angular's do in src/app/auth/: the one folder a
    // password field may be in (check-password-fields.sh).
    route('login', 'auth/login/login.tsx'),
    route('register', 'auth/register/register.tsx'),
    route('auth/google/callback', 'auth/google-callback/google-callback.tsx'),
    route('forgot-password', 'auth/forgot-password/forgot-password.tsx'),
    route('reset-password', 'auth/reset-password/reset-password.tsx'),
    route('verify-email', 'auth/verify-email/verify-email.tsx'),
    route('admin', 'routes/admin/admin.tsx'),
    route('admin/design-system', 'routes/design-system/design-system.tsx'),
    route('feedback', 'routes/feedback/feedback.tsx'),
    route('home', 'routes/home/home.tsx'),
    route('projections', 'routes/projections/projections.tsx'),
    route('projections/new', 'routes/projection-create/projection-create.tsx'),
    route('projections/:id', 'routes/draft-projection/draft-projection.tsx'),
    // Public on purpose: a share link has to open for someone who has never signed in. nginx sends
    // crawlers to an Open Graph document for this address instead (nginx.conf).
    route('s/:token', 'routes/shared-projection/shared-projection.tsx'),
    route('profile', 'routes/profile/profile.tsx'),
    route('whos-hot', 'routes/whos-hot/whos-hot.tsx'),
    route('premium', 'routes/premium/premium.tsx'),
    route('team-power-rankings', 'routes/team-power-rankings/team-power-rankings.tsx'),
    route('draft-analysis', 'routes/draft-analysis/draft-analysis.tsx'),
    route('role-changes', 'routes/role-changes/role-changes.tsx'),
    route('start-bench', 'routes/start-bench/start-bench.tsx'),
    route('player-scout', 'routes/player-scout/player-scout.tsx'),
    route('streamer-planner', 'routes/streamer-planner/streamer-planner.tsx'),
    route('draft', 'routes/draft-start/draft-start.tsx'),
    // Draft Mode's three addresses share one page, as Angular's share one component: the page is
    // the layout around them, so React Router's manifest lists its imports once, not three times.
    layout('routes/draft-mode/draft-mode.tsx', [
      route('draft/new/preset/:preset', 'routes/draft-mode/draft-mode-address.tsx', {
        id: 'routes/draft-mode/preset',
      }),
      route('draft/new/board/:board', 'routes/draft-mode/draft-mode-address.tsx', {
        id: 'routes/draft-mode/board',
      }),
      route('drafts/:id', 'routes/draft-mode/draft-mode-address.tsx', {
        id: 'routes/draft-mode/draft',
      }),
    ]),
    // Every address no route above or below matches. Its loader leaves for Angular first, for a
    // page given back to it in route-owners.json.
    route('*', 'routes/not-found/not-found.tsx'),
  ]),
  route('refunds', 'routes/refunds/refunds.tsx'),
  // The old payment addresses, which only send the visitor on to /premium, query and all.
  route('pricing', 'routes/pricing/pricing.tsx'),
  route('account', 'routes/account/account.tsx'),
  // The page Player Scout replaced, which only sends the visitor on to it, query and all.
  route('fa-scout', 'routes/fa-scout/fa-scout.tsx'),
  // A draft's old summary address, which only sends the visitor on to the draft, query and all.
  route('drafts/:id/summary', 'routes/drafts-summary/drafts-summary.tsx'),
  // A board's old draft address, which only sends the visitor on to a new draft's setup.
  route('projections/:board/draft', 'routes/board-draft/board-draft.tsx'),
] satisfies RouteConfig;
