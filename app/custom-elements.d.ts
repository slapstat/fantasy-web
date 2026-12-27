import type { DetailedHTMLProps, HTMLAttributes } from 'react';

/** A custom element as React renders it: any HTML attribute, typed as on a `<span>`. */
type CustomElement = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;

/**
 * The elements Angular's components render as their hosts, which React's ports render too, so a
 * page is made of the same boxes: a host is the flex item of a flex parent (`main.app-main`, the
 * `app-root` column), and its content lays out inside it as it did. Stylesheets and tests select
 * some by name too (the e2e suites wait for `app-root`, some thirty stylesheets select
 * `app-icon`). Angular's `<router-outlet>` is here for the same reason: it stays an empty element
 * before the page. No element here is defined as a web component; each is a plain element with
 * the name.
 */
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'app-root': CustomElement;
      'app-icon': CustomElement;
      'ng-icon': CustomElement;
      'app-player-headshot': CustomElement;
      'app-loading-indicator': CustomElement;
      'app-error-state': CustomElement;
      'app-help-tip': CustomElement;
      'app-home': CustomElement;
      'app-projection-import': CustomElement;
      'app-share-import': CustomElement;
      'app-spreadsheet-import-button': CustomElement;
      'app-spreadsheet-import-dialog': CustomElement;
      'app-profile': CustomElement;
      'app-avatar-crop-dialog': CustomElement;
      'app-projection-list': CustomElement;
      'app-share-dialog': CustomElement;
      'router-outlet': CustomElement;
      'app-lazy-environment-banner': CustomElement;
      'app-environment-banner': CustomElement;
      'app-lazy-unverified-banner': CustomElement;
      'app-unverified-banner': CustomElement;
      'app-site-footer': CustomElement;
      'app-toast': CustomElement;
      'app-consent-banner': CustomElement;
      'app-privacy': CustomElement;
      'app-terms': CustomElement;
      'app-login': CustomElement;
      'app-register': CustomElement;
      'app-google-callback': CustomElement;
      'app-forgot-password': CustomElement;
      'app-reset-password': CustomElement;
      'app-verify-email': CustomElement;
      'app-auth-form': CustomElement;
      'app-password-requirements': CustomElement;
      'app-google-sign-in-button': CustomElement;
      'app-facebook-sign-in-button': CustomElement;
      'app-yahoo-mark': CustomElement;
      'app-admin': CustomElement;
      'app-admin-premium': CustomElement;
      'app-role-changes': CustomElement;
      'app-team-power-rankings': CustomElement;
      'app-league-projection-table': CustomElement;
      'app-start-bench': CustomElement;
      'app-draft-analysis': CustomElement;
      'app-league-field': CustomElement;
      'app-feedback': CustomElement;
      'app-whos-hot': CustomElement;
      'app-game-range-selector': CustomElement;
      'app-hot-players-table': CustomElement;
      'app-league-import-button': CustomElement;
      'app-league-sync-dialog': CustomElement;
      'app-league-sync': CustomElement;
      'app-yahoo-league-sync': CustomElement;
      'app-espn-league-sync': CustomElement;
      'app-platform-switch-dialog': CustomElement;
      'app-platform-tabs': CustomElement;
      'app-synced-line': CustomElement;
      'app-notice': CustomElement;
      'app-espn-cookie-help': CustomElement;
      'app-toggle-switch': CustomElement;
      'app-position-filter': CustomElement;
      'app-team-filter': CustomElement;
      'app-player-picker': CustomElement;
      'app-position-chips': CustomElement;
      'app-team-logo': CustomElement;
      'app-premium': CustomElement;
      'app-player-scout': CustomElement;
      'app-scout-table': CustomElement;
      'app-compare-menu': CustomElement;
      'app-rank-floor': CustomElement;
      'app-drop-chip': CustomElement;
      'app-lens-switch': CustomElement;
      'app-streamer-planner': CustomElement;
      'app-league-field': CustomElement;
      'app-free-agents-table': CustomElement;
      'app-roster-table': CustomElement;
      'app-team-schedules': CustomElement;
      'app-league-settings-controls': CustomElement;
      'app-league-settings-menu': CustomElement;
      'app-columns-menu': CustomElement;
      'app-roster-slots-editor': CustomElement;
      'app-stat-weights-editor': CustomElement;
      'app-draft-start': CustomElement;
      'app-draft-projection': CustomElement;
      'app-projection-create': CustomElement;
      'app-starting-point-preview': CustomElement;
      'app-player-projections-table': CustomElement;
      'app-shared-projection': CustomElement;
      'app-stat-input': CustomElement;
      'app-toi-input': CustomElement;
      'app-position-menu': CustomElement;
      'app-decimals-menu': CustomElement;
      'app-ranking-menu': CustomElement;
      'app-full-season-dialog': CustomElement;
      'app-offseason-data-notice': CustomElement;
      'app-player-pool-notice': CustomElement;
      'app-draft-mode': CustomElement;
      'app-draft-setup': CustomElement;
      'app-draft-available-panel': CustomElement;
      'app-draft-picks-panel': CustomElement;
      'app-draft-roster-panel': CustomElement;
      'app-player-avatar': CustomElement;
      'app-player-position-chips': CustomElement;
      'app-sync-warning-dialog': CustomElement;
      'app-landing': CustomElement;
      'app-classic-landing': CustomElement;
      'app-landing-demo': CustomElement;
      'app-landing-lineup': CustomElement;
      'app-not-found': CustomElement;
    }
  }
}
