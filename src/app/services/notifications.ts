/**
 * The toasts: what both apps' toast hosts draw, and what every page calls to tell the user that
 * an action failed or worked. Free of any framework, so Angular's `NotificationService` and
 * React's toasts (`app/shared/toast/notifications.ts`) are one set of rules while both apps serve
 * pages; each app keeps its own queue, since a page load of the other app starts with none.
 */
export interface AppNotification {
  readonly id: number;
  readonly message: string;
  readonly type: 'error' | 'success';
}

export const AUTO_DISMISS_MS = 7000;
/** Shorter than a failure's: a confirmation is read at a glance, and nothing needs doing about it. */
export const SUCCESS_DISMISS_MS = 4000;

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
