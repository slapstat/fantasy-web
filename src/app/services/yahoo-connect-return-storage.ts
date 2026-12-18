/**
 * Where a user's own Yahoo connect started, in the tab's sessionStorage, free of any framework:
 * Angular's `YahooConnectReturnService` and React's pages share the key and the rules. The
 * service's comment says why the page is remembered and why only an app path is handed back.
 */

const STORAGE_KEY = 'slapstat.yahoo-connect-return';
const MAX_PATH_LENGTH = 2048;
/** A page handed back by one app, carried over the page load to the other app's page. */
const HANDED_BACK_KEY = 'slapstat.yahoo-connect-handed-back';
/** A hand-back carried longer ago than this was left by a load that never finished: dropped. */
export const HAND_BACK_LIFETIME_MS = 10_000;

export function rememberConnectReturn(path: string): void {
  try {
    if (isAppPath(path)) {
      sessionStorage.setItem(STORAGE_KEY, path);
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage blocked by a privacy mode: the connect still works and lands on projections.
  }
}

/** The remembered path, if it is still a safe app path; read once and cleared. */
export function takeConnectReturn(): string | null {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return stored !== null && isAppPath(stored) ? stored : null;
  } catch {
    // Storage blocked: nothing was remembered, so nothing is handed back.
    return null;
  }
}

export function forgetConnectReturn(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do: an entry that cannot be removed cannot be read either.
  }
}

/**
 * Keeps a page `take` handed back for the page this tab loads next, when the navigation to it
 * leaves for the other app: that is a page load, which drops the hand-back held in memory, and
 * the page would not know it is the one a connect came back to. Read once, by
 * {@link takeCarriedHandBack}, as the toasts are carried (`notifications.ts`).
 */
export function carryHandBack(path: string, now = Date.now()): void {
  try {
    sessionStorage.setItem(HANDED_BACK_KEY, JSON.stringify({ at: now, path }));
  } catch {
    // Storage refused: the page opens as on any visit, without the import dialog.
  }
}

/** The page the app before handed back, once, if it was carried in the last few seconds. */
export function takeCarriedHandBack(now = Date.now()): string | null {
  let carried: unknown;
  try {
    const raw = sessionStorage.getItem(HANDED_BACK_KEY);
    if (!raw) {
      return null;
    }
    sessionStorage.removeItem(HANDED_BACK_KEY);
    carried = JSON.parse(raw);
  } catch {
    return null;
  }
  const { at, path } = (carried ?? {}) as { at?: unknown; path?: unknown };
  return typeof at === 'number' &&
    now - at <= HAND_BACK_LIFETIME_MS &&
    typeof path === 'string' &&
    isAppPath(path)
    ? path
    : null;
}

function isAppPath(path: string): boolean {
  return (
    path.length <= MAX_PATH_LENGTH &&
    path.startsWith('/') &&
    path[1] !== '/' &&
    path[1] !== '\\' &&
    // Control characters (a tab or newline inside `/\t/host`) are stripped by URL parsers.
    ![...path].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)
  );
}
