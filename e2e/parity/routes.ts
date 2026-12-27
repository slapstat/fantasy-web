import { PROJECTION_IDS, SHARE_TOKEN } from '../mock-bff/fixtures/projections.ts';

/**
 * Every address in `src/app/app.routes.ts`, plus the few query strings a page reads on arrival.
 * The parity run visits each one in every session (signed out, and signed in as a free account,
 * a Premium one and an admin), so a route added to the app without a line here is a route no
 * wave is measured on. `routes.spec` below fails when that happens.
 */
export interface ParityRoute {
  /** The file name of its baselines, so unique and stable. */
  name: string;
  path: string;
  /** Where the browser ends up, when that is not `path`: a redirect, or a guard turning it away. */
  title?: string;
}

/** The title every page has that does not set one of its own. */
export const DEFAULT_TITLE = 'SlapStat - Top-Shelf Tools for Fantasy Hockey Managers';

const { league, category, imported, own, draft, finishedDraft } = PROJECTION_IDS;

export const PARITY_ROUTES: readonly ParityRoute[] = [
  { name: 'landing', path: '/' },
  { name: 'home', path: '/home' },
  { name: 'draft', path: '/draft' },
  { name: 'draft-new-preset-last-season', path: '/draft/new/preset/last_season' },
  { name: 'draft-new-preset-model', path: '/draft/new/preset/model' },
  { name: 'draft-new-preset-rest-of-season', path: '/draft/new/preset/rest_of_season' },
  // Starts a draft from the board and lands on it: the account's first copy, on every run, as
  // the mock forgets the account's writes before each test.
  { name: 'draft-new-board', path: `/draft/new/board/${league}` },
  { name: 'drafts-in-progress', path: `/drafts/${draft}` },
  { name: 'drafts-finished', path: `/drafts/${finishedDraft}` },
  { name: 'drafts-summary', path: `/drafts/${draft}/summary` },
  { name: 'team-power-rankings', path: '/team-power-rankings' },
  { name: 'draft-analysis', path: '/draft-analysis' },
  { name: 'projections', path: '/projections' },
  { name: 'projections-new', path: '/projections/new' },
  { name: 'projections-board-draft', path: `/projections/${league}/draft` },
  { name: 'projection-points', path: `/projections/${league}` },
  { name: 'projection-category', path: `/projections/${category}` },
  { name: 'projection-imported', path: `/projections/${imported}` },
  { name: 'projection-own', path: `/projections/${own}` },
  { name: 'projection-missing', path: '/projections/00000000-0000-4000-8000-00000000dead' },
  { name: 'shared', path: `/s/${SHARE_TOKEN}` },
  { name: 'shared-missing', path: '/s/nosuchshare1' },
  { name: 'whos-hot', path: '/whos-hot' },
  { name: 'streamer-planner', path: '/streamer-planner' },
  { name: 'player-scout', path: '/player-scout' },
  { name: 'fa-scout', path: '/fa-scout' },
  { name: 'role-changes', path: '/role-changes' },
  { name: 'start-bench', path: '/start-bench' },
  { name: 'admin', path: '/admin' },
  { name: 'admin-design-system', path: '/admin/design-system' },
  { name: 'privacy', path: '/privacy', title: 'Privacy policy - SlapStat' },
  { name: 'terms', path: '/terms', title: 'Terms and conditions - SlapStat' },
  { name: 'refunds', path: '/refunds', title: 'Terms and conditions - SlapStat' },
  { name: 'premium', path: '/premium' },
  { name: 'pricing', path: '/pricing?from=parity' },
  { name: 'account', path: '/account' },
  { name: 'feedback', path: '/feedback' },
  { name: 'profile', path: '/profile' },
  { name: 'login', path: '/login' },
  { name: 'login-return-url', path: '/login?returnUrl=%2Fprojections' },
  { name: 'register', path: '/register', title: 'Create account - SlapStat' },
  {
    name: 'register-shared-board',
    path: `/register?reason=shared-board&returnUrl=%2Fs%2F${SHARE_TOKEN}`,
    title: 'Create account - SlapStat',
  },
  { name: 'google-callback', path: '/auth/google/callback' },
  { name: 'forgot-password', path: '/forgot-password' },
  { name: 'reset-password', path: '/reset-password?token=mock-reset-token' },
  { name: 'verify-email', path: '/verify-email?token=mock-verify-token' },
  { name: 'not-found', path: '/no-such-page' },
];
