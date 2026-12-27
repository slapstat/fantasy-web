import type { CopyProjectionRequest } from '../../src/app/api/models/copy-projection-request';
import type { CreateProjectionRequest } from '../../src/app/api/models/create-projection-request';
import type { ErrorDto } from '../../src/app/api/models/error-dto';
import type { ProjectionResponse } from '../../src/app/api/models/projection-response';
import type { RenameProjectionRequest } from '../../src/app/api/models/rename-projection-request';
import type { SeededProjectionResponse } from '../../src/app/api/models/seeded-projection-response';
import type { ShareLinkResponse } from '../../src/app/api/models/share-link-response';
import type { StartDraftRequest } from '../../src/app/api/models/start-draft-request';
import type { UpdateProjectionRequest } from '../../src/app/api/models/update-projection-request';
import { FIXED_NOW, SEASON, SEASON_START_YEAR, TODAY } from './clock.ts';
import {
  authResponse,
  entitlements,
  espnSyncStatus,
  features,
  premiumCustomers,
  syncRuns,
  versions,
} from './fixtures/account.ts';
import {
  freeAgents,
  goalieSplits,
  plannerMyTeam,
  plannerWeeks,
  playerScoutPlayers,
  playerScoutTeam,
  restOfSeasonTeam,
  roleChanges,
  scheduleStrength,
  skaterSplits,
  splitSeasons,
  startBenchMyTeam,
} from './fixtures/in-season.ts';
import {
  draftAnalysis,
  LEAGUE_KEY,
  leagueDraft,
  leagueSettings,
  leagueSummary,
  rosteredPlayerIds,
  SECOND_LEAGUE_KEY,
  yahooLeagues,
} from './fixtures/leagues.ts';
import {
  GOALIES,
  INJURED,
  lastSeasonRows,
  modelRows,
  ROOKIE_IDS,
  SKATERS,
} from './fixtures/players.ts';
import { SHARE_TOKEN, sharedProjection, summaryOf } from './fixtures/projections.ts';
import { MOCK_PASSWORD, persona, type Persona } from './personas.ts';
import { stateOf, type AccountState } from './state.ts';

export interface MockRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  params: Record<string, string>;
  body: unknown;
  cookies: Record<string, string>;
  /** The persona the bearer token names, or null for a request without one. */
  who: Persona | null;
}

export interface MockResponse {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

type Handler = (request: MockRequest) => MockResponse;

interface Route {
  method: string;
  pattern: RegExp;
  names: string[];
  handler: Handler;
}

const routes: Route[] = [];

function on(method: string, path: string, handler: Handler): void {
  const names: string[] = [];
  const pattern = new RegExp(
    `^${path.replace(/:([A-Za-z]+)/g, (_, name: string) => {
      names.push(name);
      return '([^/]+)';
    })}$`,
  );
  routes.push({ method, pattern, names, handler });
}

export function match(
  method: string,
  path: string,
): { handler: Handler; params: Record<string, string> } | null {
  for (const route of routes) {
    if (route.method !== method) {
      continue;
    }
    const found = route.pattern.exec(path);
    if (found) {
      const params = Object.fromEntries(
        route.names.map((name, index) => [name, decodeURIComponent(found[index + 1])]),
      );
      return { handler: route.handler, params };
    }
  }
  return null;
}

function ok(body?: unknown, status = 200): MockResponse {
  return { status, body };
}

function error(status: number, message: string): MockResponse {
  const body: ErrorDto = { message };
  return { status, body };
}

const noContent: MockResponse = { status: 204 };

/** A handler only a signed-in persona reaches; anyone else gets the BFF's 401. */
function signedIn(
  handler: (request: MockRequest, who: Persona, state: AccountState) => MockResponse,
): Handler {
  return (request) => {
    if (!request.who) {
      return error(401, 'Unauthorized');
    }
    return handler(request, request.who, stateOf(request.who.sub));
  };
}

function adminOnly(handler: (request: MockRequest, who: Persona) => MockResponse): Handler {
  return signedIn((request, who) => (who.admin ? handler(request, who) : error(403, 'Forbidden')));
}

function premiumOnly(
  handler: (request: MockRequest, who: Persona, state: AccountState) => MockResponse,
): Handler {
  return signedIn((request, who, state) =>
    who.premium || state.premiumGranted ? handler(request, who, state) : error(403, 'Premium only'),
  );
}

const API = '/api/v1';
const REFRESH_COOKIE = 'slapstat_refresh';

function refreshCookie(sub: string | null): Record<string, string> {
  return {
    'Set-Cookie': sub
      ? `${REFRESH_COOKIE}=${sub}; Path=${API}/auth; HttpOnly; SameSite=Lax`
      : `${REFRESH_COOKIE}=; Path=${API}/auth; HttpOnly; SameSite=Lax; Max-Age=0`,
  };
}

// ---- Public -------------------------------------------------------------------------------

on('GET', `${API}/features`, () => ok(features()));
on('GET', `${API}/versions`, () => ok(versions()));
on('GET', `${API}/players/skaters`, (request) => ok(limited(SKATERS, request)));
on('GET', `${API}/players/goalies`, (request) => ok(limited(GOALIES, request)));
on('GET', `${API}/players/rookies`, () => ok({ known: true, playerIds: [...ROOKIE_IDS] }));
on('GET', `${API}/players/injuries`, () => ok({ known: true, players: INJURED }));
// No pictures: they are off for licensing, and a picture would only make a screenshot depend on it.
on('GET', `${API}/players/:id/headshot`, () => error(404, 'No headshot'));
on('GET', `${API}/shared/:token`, (request) =>
  request.params['token'] === SHARE_TOKEN ? ok(sharedProjection()) : error(404, 'Not found'),
);
on('GET', `${API}/shared/:token/avatar`, () => error(404, 'No avatar'));

function limited<T>(items: readonly T[], request: MockRequest): T[] {
  const limit = Number(request.query.get('limit'));
  return limit > 0 ? items.slice(0, limit) : [...items];
}

// ---- Authentication -------------------------------------------------------------------------

function personaOfEmail(email: unknown): Persona | null {
  const match =
    typeof email === 'string'
      ? /^e2e-(user|premium|admin)-([A-Za-z0-9_-]+)@example\.test$/.exec(email)
      : null;
  return match ? persona(match[1] as Persona['kind'], match[2]) : null;
}

on('POST', `${API}/auth/login`, (request) => {
  const body = request.body as { email?: string; password?: string } | null;
  const who = personaOfEmail(body?.email);
  if (!who || body?.password !== MOCK_PASSWORD) {
    return error(401, 'Invalid email or password');
  }
  return { status: 200, body: authResponse(who), headers: refreshCookie(who.sub) };
});
on('POST', `${API}/auth/register`, (request) => {
  const body = request.body as { email?: string } | null;
  const who = personaOfEmail(body?.email) ?? persona('user', 'registered');
  return {
    status: 201,
    body: { ...authResponse(who), emailVerified: false },
    headers: refreshCookie(who.sub),
  };
});
on('POST', `${API}/auth/refresh`, (request) => {
  const sub = request.cookies[REFRESH_COOKIE];
  const match = sub ? /^e2e-(user|premium|admin)-(.+)$/.exec(sub) : null;
  if (!match) {
    return error(401, 'No session');
  }
  const who = persona(match[1] as Persona['kind'], match[2]);
  return { status: 200, body: authResponse(who), headers: refreshCookie(who.sub) };
});
on('POST', `${API}/auth/logout`, () => ({ status: 204, headers: refreshCookie(null) }));
on('POST', `${API}/auth/verify`, () => ok());
on('POST', `${API}/auth/verify/resend`, () => ok());
on('POST', `${API}/auth/password/forgot`, () => ok());
on('POST', `${API}/auth/password/reset`, () => ok());
on('POST', `${API}/auth/google/code`, () => error(401, 'Google sign-in is not mocked'));
on('POST', `${API}/auth/google`, () => error(401, 'Google sign-in is not mocked'));
on('POST', `${API}/auth/facebook`, () => error(401, 'Facebook sign-in is not mocked'));

// ---- Account and billing --------------------------------------------------------------------

on(
  'GET',
  `${API}/account`,
  signedIn((_, who, state) =>
    ok(state.username ? { email: who.email, username: state.username } : { email: who.email }),
  ),
);
on(
  'PUT',
  `${API}/account/username`,
  signedIn((request, who, state) => {
    const username = (request.body as { username?: string } | null)?.username ?? '';
    state.username = username;
    return ok({ email: who.email, username });
  }),
);
on(
  'GET',
  `${API}/account/avatar`,
  signedIn(() => noContent),
);
on(
  'PUT',
  `${API}/account/avatar`,
  signedIn((_, __, state) => {
    state.hasAvatar = true;
    return noContent;
  }),
);
on(
  'DELETE',
  `${API}/account/avatar`,
  signedIn(() => noContent),
);
on(
  'POST',
  `${API}/account/sessions/revoke`,
  signedIn(() => noContent),
);
on(
  'GET',
  `${API}/billing/entitlements`,
  signedIn((_, who, state) => ok(entitlements(who, state.premiumGranted))),
);
on(
  'POST',
  `${API}/billing/checkout-session`,
  signedIn(() => ok({ checkoutUrl: 'http://localhost/__mock/checkout' })),
);
on(
  'POST',
  `${API}/billing/portal-session`,
  signedIn(() => ok({ portalUrl: 'http://localhost/__mock/portal' })),
);
on(
  'POST',
  `${API}/feedback`,
  signedIn(() => noContent),
);

// ---- Projections ----------------------------------------------------------------------------

function freeName(state: AccountState, wanted: string): string {
  const taken = new Set([...state.projections.values()].map((projection) => projection.name));
  if (!taken.has(wanted)) {
    return wanted;
  }
  for (let n = 2; ; n++) {
    const candidate = `${wanted} (${n})`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}

/** The next id for one account's new board: the same on every run that writes the same boards. */
function newId(state: AccountState): string {
  state.minted += 1;
  return `00000000-0000-4000-9000-${String(state.minted).padStart(12, '0')}`;
}

function stamp(): string {
  return FIXED_NOW.toISOString();
}

on(
  'GET',
  `${API}/projections`,
  signedIn((_, __, state) => ok([...state.projections.values()].map(summaryOf))),
);
on(
  'POST',
  `${API}/projections`,
  signedIn((request, who, state) => {
    const body = request.body as CreateProjectionRequest;
    if (body.source === 'model' && !who.premium) {
      return error(403, 'Premium only');
    }
    const players =
      body.data.players.length > 0
        ? body.data.players
        : body.source === 'model' || body.source === 'rest_of_season'
          ? modelRows()
          : lastSeasonRows();
    const projection: ProjectionResponse = {
      id: newId(state),
      name: freeName(state, body.name),
      autoNamed: false,
      kind: body.kind ?? 'projection',
      season: SEASON,
      createdAt: stamp(),
      updatedAt: stamp(),
      data: { ...body.data, players },
    };
    state.projections.set(projection.id, projection);
    return ok(projection, 201);
  }),
);
on(
  'GET',
  `${API}/projections/:id`,
  signedIn((request, _, state) => {
    const projection = state.projections.get(request.params['id']);
    return projection ? ok(projection) : error(404, 'Not found');
  }),
);
on(
  'PUT',
  `${API}/projections/:id`,
  signedIn((request, _, state) => {
    const projection = state.projections.get(request.params['id']);
    if (!projection) {
      return error(404, 'Not found');
    }
    const body = request.body as UpdateProjectionRequest;
    const updated: ProjectionResponse = {
      ...projection,
      name: body.name,
      updatedAt: stamp(),
      data: {
        ...projection.data,
        ...body.data,
        players: body.data.players ?? projection.data.players,
      },
    };
    state.projections.set(updated.id, updated);
    return ok(updated);
  }),
);
on(
  'DELETE',
  `${API}/projections/:id`,
  signedIn((request, _, state) =>
    state.projections.delete(request.params['id']) ? noContent : error(404, 'Not found'),
  ),
);
on(
  'PUT',
  `${API}/projections/:id/name`,
  signedIn((request, _, state) => {
    const projection = state.projections.get(request.params['id']);
    if (!projection) {
      return error(404, 'Not found');
    }
    const body = request.body as RenameProjectionRequest;
    const renamed = { ...projection, name: freeName(state, body.name), autoNamed: !!body.derived };
    state.projections.set(renamed.id, renamed);
    return ok(summaryOf(renamed));
  }),
);
on(
  'GET',
  `${API}/projections/:id/share`,
  signedIn((request, _, state) => {
    const share = state.shares.get(request.params['id']);
    return share ? ok(share) : error(404, 'Not shared');
  }),
);
on(
  'PUT',
  `${API}/projections/:id/share`,
  signedIn((request, _, state) => {
    const id = request.params['id'];
    const share: ShareLinkResponse = state.shares.get(id) ?? {
      token: `mock${id.slice(-6)}`,
      shareUrl: `http://localhost:4200/s/mock${id.slice(-6)}`,
      createdAt: stamp(),
      updatedAt: stamp(),
    };
    state.shares.set(id, { ...share, updatedAt: stamp() });
    return ok(state.shares.get(id));
  }),
);
on(
  'POST',
  `${API}/projections/:id/drafts`,
  signedIn((request, _, state) => {
    const source = state.projections.get(request.params['id']);
    if (!source) {
      return error(404, 'Not found');
    }
    const body = request.body as StartDraftRequest;
    const draft: ProjectionResponse = {
      id: newId(state),
      name: freeName(state, body.name ?? source.name),
      autoNamed: !body.name,
      kind: 'draft',
      season: SEASON,
      sourceProjectionId: source.id,
      createdAt: stamp(),
      updatedAt: stamp(),
      data: { ...body.data, players: source.data.players },
    };
    state.projections.set(draft.id, draft);
    return ok(draft, 201);
  }),
);
function fromShare(kind: 'imported' | 'projection'): Handler {
  return signedIn((request, _, state) => {
    const body = request.body as CopyProjectionRequest;
    if (body.token !== SHARE_TOKEN) {
      return error(404, 'Not found');
    }
    const shared = sharedProjection();
    const copy: ProjectionResponse = {
      id: newId(state),
      name: freeName(state, shared.name),
      autoNamed: true,
      kind,
      season: SEASON,
      // A follow alone carries the link it came from: a copy is the reader's own.
      ...(kind === 'imported'
        ? { origin: { authorUsername: shared.authorUsername, shareToken: shared.token } }
        : {}),
      createdAt: stamp(),
      updatedAt: stamp(),
      data: { settings: shared.data.settings, players: lastSeasonRows() },
    };
    state.projections.set(copy.id, copy);
    return ok(copy, 201);
  });
}
on('POST', `${API}/projections/imports`, fromShare('imported'));
on('POST', `${API}/projections/copies`, fromShare('projection'));

// ---- The model ------------------------------------------------------------------------------

on(
  'GET',
  `${API}/projection-model/seed`,
  premiumOnly(() => {
    const players = modelRows();
    const seeded: SeededProjectionResponse = {
      season: SEASON_START_YEAR,
      modelVersion: 'mock-1',
      players,
      skaters: SKATERS.length,
      goalies: GOALIES.length,
      goaliesWithoutWorkload: 0,
      unmapped: 0,
    };
    return ok(seeded);
  }),
);
on(
  'GET',
  `${API}/projection-model/board`,
  premiumOnly(() => ok({ players: modelRows() })),
);
on(
  'GET',
  `${API}/projection-model/rest-of-season/status`,
  signedIn(() => ok({ available: true })),
);
on(
  'GET',
  `${API}/projection-model/splits/seasons`,
  signedIn(() => ok(splitSeasons())),
);
on(
  'GET',
  `${API}/projection-model/splits/skaters`,
  signedIn((request) => ok(skaterSplits(Number(request.query.get('lastGames') ?? 10)))),
);
on(
  'GET',
  `${API}/projection-model/splits/goalies`,
  signedIn((request) => ok(goalieSplits(Number(request.query.get('lastGames') ?? 10)))),
);

// ---- Leagues ----------------------------------------------------------------------------------

function knownLeague(key: string): boolean {
  return key === LEAGUE_KEY || key === SECOND_LEAGUE_KEY;
}

on(
  'GET',
  `${API}/yahoo/connection`,
  signedIn(() => ok({ connected: true })),
);
on(
  'POST',
  `${API}/yahoo/connect`,
  signedIn(() => ok({ authorizeUrl: 'http://localhost/__mock/yahoo-consent' })),
);
on(
  'POST',
  `${API}/yahoo/connect/complete`,
  signedIn((request) =>
    (request.body as { code?: string } | null)?.code === 'mock-link-code'
      ? ok({ connected: true })
      : error(404, 'Link expired'),
  ),
);
on(
  'GET',
  `${API}/yahoo/leagues`,
  signedIn(() => ok(yahooLeagues())),
);
on(
  'GET',
  `${API}/yahoo/leagues/:leagueKey/projection-settings`,
  signedIn((request) =>
    knownLeague(request.params['leagueKey'])
      ? ok(leagueSettings(request.params['leagueKey']))
      : error(404, 'No such league'),
  ),
);
on(
  'GET',
  `${API}/yahoo/leagues/:leagueKey/draft`,
  signedIn((request) =>
    knownLeague(request.params['leagueKey']) ? ok(leagueDraft()) : error(404, 'No such league'),
  ),
);
on(
  'GET',
  `${API}/espn/credentials`,
  signedIn(() => ok({ hasCredentials: false })),
);
on(
  'PUT',
  `${API}/espn/credentials`,
  signedIn(() => noContent),
);
on(
  'DELETE',
  `${API}/espn/credentials`,
  signedIn(() => noContent),
);
on(
  'GET',
  `${API}/espn/leagues/:leagueId/projection-settings`,
  signedIn(() => error(404, 'No such league')),
);
on(
  'GET',
  `${API}/leagues/rostered-players`,
  signedIn(() => ok({ playerIds: rosteredPlayerIds() })),
);
function summary(request: MockRequest): MockResponse {
  const source = (request.query.get('source') ?? 'last_season') as
    'model' | 'last_season' | 'projection';
  return ok(leagueSummary(source));
}
on('GET', `${API}/league-summaries/yahoo/:leagueKey`, signedIn(summary));
on(
  'GET',
  `${API}/league-summaries/espn/:leagueId`,
  signedIn(() => error(404, 'No such league')),
);
on('GET', `${API}/league-summaries/drafts/:draftId`, signedIn(summary));
on(
  'GET',
  `${API}/draft-analysis/yahoo/:leagueKey`,
  signedIn(() => ok(draftAnalysis())),
);

// ---- In season --------------------------------------------------------------------------------

on(
  'GET',
  `${API}/streamer-planner/weeks`,
  signedIn(() => ok(plannerWeeks())),
);
on(
  'GET',
  `${API}/streamer-planner/teams`,
  signedIn((request) =>
    ok(scheduleStrength(request.query.get('start') ?? TODAY, request.query.get('end') ?? TODAY)),
  ),
);
on(
  'GET',
  `${API}/streamer-planner/my-team`,
  signedIn((request) =>
    ok(plannerMyTeam(request.query.get('start') ?? TODAY, request.query.get('end') ?? TODAY)),
  ),
);
on(
  'GET',
  `${API}/streamer-planner/free-agents`,
  signedIn((request) =>
    ok(freeAgents(request.query.get('start') ?? TODAY, request.query.get('end') ?? TODAY)),
  ),
);
on(
  'GET',
  `${API}/start-bench/my-team`,
  signedIn((request) => ok(startBenchMyTeam(request.query.get('date') ?? TODAY))),
);
on(
  'GET',
  `${API}/start-bench/rest-of-season`,
  signedIn(() => ok(restOfSeasonTeam())),
);
on(
  'GET',
  `${API}/player-scout/players`,
  signedIn((request) => ok(playerScoutPlayers(request.query.get('since')))),
);
on(
  'GET',
  `${API}/player-scout/my-team`,
  signedIn(() => ok(playerScoutTeam())),
);
on(
  'GET',
  `${API}/role-changes`,
  signedIn((request) => ok(roleChanges(Number(request.query.get('recentGames') ?? 5)))),
);

// ---- Admin ----------------------------------------------------------------------------------

on(
  'GET',
  `${API}/admin/yahoo/connection`,
  adminOnly(() => ok({ connected: true })),
);
on(
  'POST',
  `${API}/admin/yahoo/connect`,
  adminOnly(() => ok({ authorizeUrl: 'http://localhost/__mock/yahoo-consent' })),
);
on(
  'POST',
  `${API}/admin/yahoo/connect/complete`,
  adminOnly(() => ok({ connected: true })),
);
on(
  'GET',
  `${API}/admin/yahoo/leagues`,
  adminOnly(() => ok(yahooLeagues())),
);
on(
  'GET',
  `${API}/admin/yahoo/probe`,
  adminOnly((request) =>
    ok({
      ok: true,
      status: 200,
      path: `game/${request.query.get('gameKey') ?? 'nhl'}/players`,
      players: 25,
    }),
  ),
);
on(
  'GET',
  `${API}/admin/yahoo/probe/league`,
  adminOnly(() => ok({ ok: true, status: 200, path: 'league', body: '{}' })),
);
on(
  'GET',
  `${API}/admin/player/sync/runs`,
  adminOnly(() => ok(syncRuns())),
);
on(
  'POST',
  `${API}/admin/player/sync`,
  adminOnly(() => ok({ status: 'started' })),
);
on(
  'GET',
  `${API}/admin/espn/players/sync/latest`,
  adminOnly(() => ok(espnSyncStatus())),
);
on(
  'POST',
  `${API}/admin/espn/players/sync`,
  adminOnly(() => ({ status: 202, body: { status: 'started' } })),
);
on(
  'GET',
  `${API}/admin/premium/customers`,
  adminOnly(() => ok(premiumCustomers())),
);
on(
  'POST',
  `${API}/admin/premium/grants`,
  adminOnly((request, who) => {
    const body = request.body as { email?: string; months?: number; reason?: string } | null;
    return ok(
      {
        userId: 'e2e-user-granted',
        email: body?.email ?? '',
        expiresAt: '2027-06-01T00:00:00Z',
        grantedBy: who.email,
        reason: body?.reason,
      },
      201,
    );
  }),
);
on(
  'DELETE',
  `${API}/admin/premium/grants/:userId`,
  adminOnly(() => noContent),
);
on(
  'GET',
  `${API}/admin/streamer-planner/free-agents`,
  adminOnly((request) =>
    ok(freeAgents(request.query.get('start') ?? TODAY, request.query.get('end') ?? TODAY)),
  ),
);
