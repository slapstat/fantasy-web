import type { ProjectionResponse } from '../../src/app/api/models/projection-response';
import type { ShareLinkResponse } from '../../src/app/api/models/share-link-response';
import { initialUsername } from './fixtures/account.ts';
import { initialProjections } from './fixtures/projections.ts';
import { personaOf } from './personas.ts';

/**
 * What one account has written: its boards, its share links, its public name. Kept per `sub` and
 * made on first use from the fixtures, so every run of every persona starts from the same
 * boards, and a flow that saves (under a `sub` of its own) leaves the parity pages untouched.
 */
export interface AccountState {
  projections: Map<string, ProjectionResponse>;
  shares: Map<string, ShareLinkResponse>;
  username: string | null;
  hasAvatar: boolean;
  premiumGranted: boolean;
  /** How many boards this account has made, which numbers the next one's id. */
  minted: number;
}

const accounts = new Map<string, AccountState>();

/**
 * Made once and shared by every account: a write replaces an account's entry rather than changing
 * the board in place, so nothing here is ever modified, and hundreds of accounts in a parity run
 * cost one set of boards rather than hundreds.
 */
const INITIAL_PROJECTIONS = initialProjections();

export function stateOf(sub: string): AccountState {
  let state = accounts.get(sub);
  if (!state) {
    state = {
      projections: new Map(INITIAL_PROJECTIONS.map((projection) => [projection.id, projection])),
      shares: new Map(),
      username: initialUsernameOf(sub),
      hasAvatar: false,
      premiumGranted: false,
      minted: 0,
    };
    accounts.set(sub, state);
  }
  return state;
}

/** Forgets every account's writes (`POST /__mock/reset`), or one account's. */
export function reset(sub?: string): void {
  if (sub) {
    accounts.delete(sub);
  } else {
    accounts.clear();
  }
}

function initialUsernameOf(sub: string): string | null {
  const who = personaOf(sub);
  return who ? initialUsername(who) : null;
}
