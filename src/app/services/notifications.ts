/**
 * The toasts: what both apps' toast hosts draw, and what every page calls to tell the user that
 * an action failed or worked. Free of any framework, so Angular's `NotificationService` and
 * React's toasts (`app/shared/toast/notifications.ts`) are one set of rules while both apps serve
 * pages. Each app keeps its own queue; a move from one app to the other, a page load, carries the
 * toasts on screen over (`carryOver`, `takeCarried`), as a move within one app keeps them.
 */
export interface AppNotification {
  readonly id: number;
  readonly message: string;
  readonly type: 'error' | 'success';
}

export const AUTO_DISMISS_MS = 7000;
/** Shorter than a failure's: a confirmation is read at a glance, and nothing needs doing about it. */
export const SUCCESS_DISMISS_MS = 4000;

/** Where the toasts on screen wait for the tab's next page while a move between the apps loads it. */
const CARRIED_KEY = 'slapstat.carried-notifications';
/** Toasts carried longer ago than this were left by a load that never finished: dropped. */
export const CARRY_LIFETIME_MS = 10_000;

/** The tab's sessionStorage, or null where there is none (a build) or it is refused. */
export function tabStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Sends a failure the user was told about to error reporting, with what it was written about. */
export type ReportMessage = (message: string, context?: Record<string, unknown>) => void;

export class Notifications {
  private nextId = 0;
  private active: readonly AppNotification[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(private readonly report: ReportMessage) {}

  /** The toasts on screen, oldest first; a new array whenever one comes or goes. */
  readonly current = (): readonly AppNotification[] => this.active;

  /** Hears every change of `current`; returns what stops it hearing. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Every discrete user action that failed comes through here, which makes it the one place that
   * knows about them. Telling the user and telling ourselves are the same event, so it reports as
   * well as renders — an unreported failure is one we learn about from an email, if at all.
   *
   * `context` goes to the report only, never on screen: the user reads the sentence, we need
   * whatever the sentence was written about.
   */
  error(message: string, context?: Record<string, unknown>): void {
    this.report(message, context);
    this.show(message, 'error', AUTO_DISMISS_MS);
  }

  /**
   * Something the user asked for that is not there to have, such as an address naming a draft
   * this account does not hold. It reads like a failure, but nothing is at fault, so it is not
   * reported: an expected outcome in the error feed is noise that hides the real faults.
   */
  notice(message: string): void {
    this.show(message, 'error', AUTO_DISMISS_MS);
  }

  /**
   * Confirms an action that worked, for the moment after the press only: what stays true
   * afterwards belongs on the page itself (the button that now says Unfollow), not in a line of
   * text that outlives the moment. Not reported, since nothing went wrong.
   */
  success(message: string): void {
    this.show(message, 'success', SUCCESS_DISMISS_MS);
  }

  dismiss(id: number): void {
    this.update(this.active.filter((notification) => notification.id !== id));
  }

  /**
   * Keeps the toasts on screen for the page this tab loads next, when a navigation leaves for the
   * other app: that is a page load, which would drop them where a navigation within one app keeps
   * them (the editor that cannot find a board says so on its way to the list, which is React's).
   */
  carryOver(storage: Storage | null, now = Date.now()): void {
    if (!storage || this.active.length === 0) {
      return;
    }
    const toasts = this.active.map(({ message, type }) => ({ message, type }));
    try {
      storage.setItem(CARRIED_KEY, JSON.stringify({ at: now, toasts }));
    } catch {
      // Storage full or refused: the toasts go with the page, as they did before.
    }
  }

  /**
   * Shows what the page before carried over, once and afresh, and reports none of it again: the
   * failure was reported when it was first shown.
   */
  takeCarried(storage: Storage | null, now = Date.now()): void {
    let carried: unknown;
    try {
      const raw = storage?.getItem(CARRIED_KEY);
      if (!raw) {
        return;
      }
      storage?.removeItem(CARRIED_KEY);
      carried = JSON.parse(raw);
    } catch {
      return;
    }
    const { at, toasts } = (carried ?? {}) as { at?: unknown; toasts?: unknown };
    if (typeof at !== 'number' || now - at > CARRY_LIFETIME_MS || !Array.isArray(toasts)) {
      return;
    }
    for (const toast of toasts as { message?: unknown; type?: unknown }[]) {
      if (typeof toast.message !== 'string') {
        continue;
      }
      if (toast.type === 'success') {
        this.show(toast.message, 'success', SUCCESS_DISMISS_MS);
      } else if (toast.type === 'error') {
        this.show(toast.message, 'error', AUTO_DISMISS_MS);
      }
    }
  }

  private show(message: string, type: AppNotification['type'], dismissAfterMs: number): void {
    const id = this.nextId++;
    this.update([...this.active, { id, message, type }]);
    setTimeout(() => this.dismiss(id), dismissAfterMs);
  }

  private update(next: readonly AppNotification[]): void {
    if (next.length === this.active.length && next.every((n, i) => n === this.active[i])) {
      return;
    }
    this.active = next;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}
