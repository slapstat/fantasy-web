/**
 * The game range of Who's Hot, free of any framework: Angular's `GameRangeSelectorComponent` and
 * React's `GameRangeSelector` read the same presets, bounds and rules from here.
 */

/**
 * "The last N games", sent to the server as a count. Each team's own last N is counted back from
 * the latest game that team has played, so mid-season, when teams stand on different game
 * numbers, no pair of bounds could say it.
 */
export interface LastGamesPreset {
  label: string;
  lastGames: number;
}

/**
 * A part of the season fixed by its length, the same game numbers for every team.
 *
 * Kept by name rather than as the games it covers, so it means the same part of whichever season
 * it is looked at in. Kept as its numbers, "Full season" picked in 2025-26 went on meaning games
 * 0-82 once the page moved to 2026-27, which is 84 games long: the pill went dark and the last two
 * games were left out.
 */
export type SeasonSpan = 'firstHalf' | 'secondHalf' | 'fullSeason';

export interface SpanPreset {
  label: string;
  seasonSpan: SeasonSpan;
}

export type RangePreset = LastGamesPreset | SpanPreset;

/**
 * The one range a free account gets: the most recent form, which is what the page is for at its
 * simplest. Everything else about the range — the other presets and the rail — is premium.
 *
 * Exported because the page has to agree with the pills about what "the free range" is: it opens
 * on this range and falls back to it when an account is not premium, and two independent
 * definitions of "last 5" would drift the first time one of them changed.
 */
export const FREE_PRESET: LastGamesPreset = { label: 'Last 5', lastGames: 5 };

/**
 * Where the rail starts: before the season's first game. A range reaching back this far holds
 * everyone's season from its start, so it takes in the players who have not played a game in it
 * yet too — on the board with nothing measured, rather than missing from it.
 *
 * That is what "the last 5" is a few nights into a season, when no team has played five and some
 * have played none: games 0-2. Drawn as 1-2 it asked only about players who had dressed, so every
 * team yet to play was absent from the board, and the board read as though it hid them. The first
 * half and the full season start here too, since both run from the season's start.
 */
export const BEFORE_FIRST_GAME = 0;

/** The first game there is. A range that starts here measures only the players who dressed. */
export const FIRST_GAME = 1;

/**
 * Where "the last N" falls on the rail: back from the latest game the season has reached, and no
 * further back than its start. The server counts each team's own last N, so this is only where
 * the rail draws it.
 */
export function lastGamesRange(
  latestGame: number,
  lastGames: number,
): { from: number; to: number } {
  return { from: Math.max(BEFORE_FIRST_GAME, latestGame - lastGames + 1), to: latestGame };
}

/** How many games a range covers. Starting before the first game adds none. */
export function gamesIn(fromGame: number, toGame: number): number {
  return toGame - Math.max(FIRST_GAME, fromGame) + 1;
}

const SEASON_SPAN_RANGES: Record<
  SeasonSpan,
  (scheduleLength: number) => { from: number; to: number }
> = {
  firstHalf: (games) => ({ from: BEFORE_FIRST_GAME, to: Math.ceil(games / 2) }),
  secondHalf: (games) => ({ from: Math.ceil(games / 2) + 1, to: games }),
  fullSeason: (games) => ({ from: BEFORE_FIRST_GAME, to: games }),
};

/** The games a part of the season covers, in a season of this length. */
export function seasonSpanRange(
  seasonSpan: SeasonSpan,
  scheduleLength: number,
): { from: number; to: number } {
  return SEASON_SPAN_RANGES[seasonSpan](scheduleLength);
}

/** Whether a stored value is a part of the season this page still knows how to draw. */
export function isSeasonSpan(value: unknown): value is SeasonSpan {
  return typeof value === 'string' && Object.hasOwn(SEASON_SPAN_RANGES, value);
}

export const PRESETS: RangePreset[] = [
  FREE_PRESET,
  { label: 'Last 10', lastGames: 10 },
  { label: 'Last 20', lastGames: 20 },
  { label: 'Last 30', lastGames: 30 },
  { label: 'First half', seasonSpan: 'firstHalf' },
  { label: 'Second half', seasonSpan: 'secondHalf' },
  { label: 'Full season', seasonSpan: 'fullSeason' },
];

export function isLastGames(preset: RangePreset): preset is LastGamesPreset {
  return 'lastGames' in preset;
}
