import { afterEach, vi } from 'vitest';
import { session } from '../app-services';
import { SIGNED_OUT, type SessionSnapshot } from '../session/session-store';

/**
 * Puts the app's session in the state a spec needs, signed in or out, with an email for the token
 * to claim; every spec that calls it is signed out again afterwards.
 */
export function signIn(state: Partial<SessionSnapshot> = {}, email: string | null = null): void {
  session.snapshot.set({ loggedIn: true, admin: false, emailVerified: true, ...state });
  vi.spyOn(session, 'email').mockReturnValue(email);
}

afterEach(() => {
  session.snapshot.set(SIGNED_OUT);
});
