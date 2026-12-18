import { Injectable, inject, signal } from '@angular/core';
import { ErrorReportingService } from './error-reporting.service';
import { type AppNotification, Notifications, tabStorage } from './notifications';

export type { AppNotification } from './notifications';

/**
 * Angular's toasts, on the rules both apps share (`notifications.ts`, where each method says what
 * it is for): `error` reports and shows, `notice` and `success` only show.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly reporting = inject(ErrorReportingService);
  private readonly queue = new Notifications((message, context) =>
    this.reporting.reportMessage(message, context),
  );

  private readonly active = signal<readonly AppNotification[]>(this.queue.current());
  readonly notifications = this.active.asReadonly();

  constructor() {
    this.queue.subscribe(() => this.active.set(this.queue.current()));
    // What a React page had on screen as it handed the tab to this app.
    this.queue.takeCarried(tabStorage());
  }

  error(message: string, context?: Record<string, unknown>): void {
    this.queue.error(message, context);
  }

  notice(message: string): void {
    this.queue.notice(message);
  }

  success(message: string): void {
    this.queue.success(message);
  }

  dismiss(id: number): void {
    this.queue.dismiss(id);
  }

  /** Keeps the toasts on screen for the React page this tab loads next. */
  carryOver(): void {
    this.queue.carryOver(tabStorage());
  }
}
