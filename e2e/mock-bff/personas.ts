/**
 * Who a run is signed in as. The mock reads the persona off the bearer token's `sub` claim, and
 * keeps each `sub`'s writes apart from every other's, so a flow that saves (with a `sub` of its
 * own) never changes what a parity page shows.
 *
 * Nothing here is anyone real: the addresses are on `example.test`, a name reserved for testing.
 */
export type PersonaKind = 'user' | 'premium' | 'admin';

export interface Persona {
  kind: PersonaKind;
  /** The account id, as the JWT's `sub` carries it. */
  sub: string;
  email: string;
  admin: boolean;
  premium: boolean;
}

/** The persona a `sub` names: `e2e-<kind>-<anything>`. Null for a `sub` the mock does not know. */
export function personaOf(sub: string): Persona | null {
  const match = /^e2e-(user|premium|admin)-[A-Za-z0-9_-]+$/.exec(sub);
  if (!match) {
    return null;
  }
  const kind = match[1] as PersonaKind;
  return {
    kind,
    sub,
    email: `${sub}@example.test`,
    admin: kind === 'admin',
    premium: kind === 'premium',
  };
}

/** The persona of kind `kind` with a tag of its own (a flow's own writes stay its own). */
export function persona(kind: PersonaKind, tag = 'parity'): Persona {
  const found = personaOf(`e2e-${kind}-${tag}`);
  if (!found) {
    throw new Error(`Not a persona tag: ${tag}`);
  }
  return found;
}

function base64url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

/**
 * A token the web reads as a session. The web never checks the signature (the BFF does), and
 * reads only `sub` and `email`; `exp` is far in the future so no reader can take it as expired.
 */
export function fakeJwt(who: Persona): string {
  const header = base64url(JSON.stringify({ alg: 'none', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({ sub: who.sub, email: who.email, exp: 4_102_444_800 /* 2100-01-01 */ }),
  );
  return `${header}.${claims}.mock-signature`;
}

/** The `sub` of a bearer token, or null for anything that is not one of `fakeJwt`'s. */
export function subOfToken(token: string): string | null {
  const payload = token.split('.')[1];
  if (!payload) {
    return null;
  }
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: unknown;
    };
    return typeof claims.sub === 'string' ? claims.sub : null;
  } catch {
    return null;
  }
}

/** The league the signed-in fixtures hold, as `LeagueChoiceService` remembers it. */
export const REMEMBERED_LEAGUE = {
  platform: 'YAHOO',
  leagueId: '465.l.4242',
  name: 'Lakeside Keepers',
} as const;

/**
 * Who's Hot as a visit that synced the remembered league leaves it (`WhosHotSettingsService`), so
 * the page draws its board rather than asking for a league: the last 5, scored by the default
 * columns, as a first sync of a points league sets them.
 */
const WHOS_HOT_SYNCED = {
  version: 3,
  season: null,
  lastGames: 5,
  seasonSpan: null,
  activeScoringColumns: ['goals', 'assists', 'ppp', 'hits', 'blocks', 'w', 'sv', 'ga'],
  activeUtilityColumns: ['gp'],
  yahooSync: {
    leagueName: REMEMBERED_LEAGUE.name,
    leagueKey: REMEMBERED_LEAGUE.leagueId,
    syncedAt: '2026-12-15T12:00:00.000Z',
  },
};

/**
 * What the browser holds for a signed-in persona before the first page: the session keys the app
 * reads (`AuthService`), the analytics consent already declined, and, where `league` is set, a
 * league remembered on the device, and synced on Who's Hot, so the league pages open on it rather
 * than on their picker.
 */
export function localStorageFor(
  who: Persona,
  options: { league?: boolean } = {},
): { name: string; value: string }[] {
  const entries = [
    { name: 'auth_token', value: fakeJwt(who) },
    { name: 'is_admin', value: String(who.admin) },
    { name: 'email_verified', value: 'true' },
    { name: 'slapstat_analytics_consent', value: '0' },
  ];
  if (options.league) {
    entries.push({ name: 'slapstat.league', value: JSON.stringify(REMEMBERED_LEAGUE) });
    entries.push({ name: 'slapstat.whosHot.settings', value: JSON.stringify(WHOS_HOT_SYNCED) });
  }
  return entries;
}

/** The one password the mock accepts, for any `e2e-<kind>-<tag>@example.test` address. */
export const MOCK_PASSWORD = 'mock-password-1';
