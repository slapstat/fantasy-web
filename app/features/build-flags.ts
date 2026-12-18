import { environment } from '../../src/environments/environment';

/**
 * The flags a build is made with, from the environment file the Dockerfile fills in: Angular's
 * `environment.prod.ts` in a production build, which React's build reads too (`vite.config.ts`),
 * so one build argument switches a feature in both apps. A page reads its flag from here rather
 * than from the environment file, so the flags React's pages use are listed in one place.
 */
export const buildFlags = {
  environmentName: environment.environmentName,
  version: environment.version,
  googleClientId: environment.googleClientId,
  facebookAppId: environment.facebookAppId,
  facebookLoginEnabled: environment.facebookLoginEnabled,
  yahooSyncDisabled: environment.yahooSyncDisabled,
  espnLeaguesEnabled: environment.espnLeaguesEnabled,
  whosHotEnabled: environment.whosHotEnabled,
  offseasonEnabled: environment.offseasonEnabled,
  spreadsheetImportEnabled: environment.spreadsheetImportEnabled,
  tiersEnabled: environment.tiersEnabled,
  premiumComingSoon: environment.premiumComingSoon,
  manualRankingEnabled: environment.manualRankingEnabled,
  sharedNoticeEnabled: environment.sharedNoticeEnabled,
  newLandingEnabled: environment.newLandingEnabled,
  premiumBasePriceUsd: environment.premiumBasePriceUsd,
} as const;
