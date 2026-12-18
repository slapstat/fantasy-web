import { Injectable, signal } from '@angular/core';
import { AnalyticsClient, type ConsentDecision } from './analytics-client';

// The client and its rules live in analytics-client.ts, which React's analytics shares;
// re-exported so this file stays the import site Angular's callers and specs reach for.
export {
  type AnalyticsEvent,
  CONSENT_STORAGE_KEY,
  type ConsentDecision,
  redactEvent,
} from './analytics-client';

/**
 * Angular's handle on the app's one PostHog client (analytics-client.ts says what it sends and
 * what consent changes). Off unless `environment.posthogKey` is set.
 */
@Injectable({
  providedIn: 'root',
})
export class AnalyticsService extends AnalyticsClient {
  /**
   * The banner reads this. Null while analytics is disabled or posthog is still loading —
   * both cases mean "render nothing".
   */
  readonly consentDecision = signal<ConsentDecision | null>(null);

  constructor() {
    super();
    // The service lives as long as the app, so nothing ever needs to stop listening.
    this.onConsentChange(() => this.consentDecision.set(this.consent()));
  }
}
