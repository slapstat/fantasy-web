/**
 * Where a user's own Yahoo connect started, in the tab's sessionStorage, free of any framework:
 * Angular's `YahooConnectReturnService` and React's pages share the key and the rules. The
 * service's comment says why the page is remembered and why only an app path is handed back.
 */

const STORAGE_KEY = 'slapstat.yahoo-connect-return';
const MAX_PATH_LENGTH = 2048;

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
