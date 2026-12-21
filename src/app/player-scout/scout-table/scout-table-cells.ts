// What Player Scout's table writes in its cells, framework-free so Angular's `ScoutTableComponent`
// and React's `ScoutTable` (app/routes/player-scout/scout-table/) run one copy. Moved verbatim
// from scout-table.ts; the methods of the component that are pure functions of their arguments
// are here as plain functions, and the component keeps them under the same names.
import { DEFAULT_DECIMAL_SETTINGS } from '../../draft-projection/projection-settings-section/model';
import {
  LOWER_IS_BETTER_SCORING_STAT_KEYS,
  RATE_STAT_KEYS,
  ScoringStatKey,
} from '../../models/stat-key.model';
import { formatToi, LineStat, NO_RATE } from '../../streamer-planner/planner-free-agents';
import { listingLabel } from '../lineup-role';
import { ScoutRow, statOf, toiPerGame } from '../scout-ranking';
import { OUT_STATUSES } from '../trade-roster';

/** A change since the chosen day, as a cell writes it under the figure: "+2.4", and which way. */
export interface Delta {
  readonly text: string;
  readonly dir: 'up' | 'down' | 'flat';
}

/** A player's line in the league's categories, each with its change, ready to draw. */
export interface ScoutEntry {
  readonly row: ScoutRow;
  readonly cells: readonly { readonly stat: LineStat | null; readonly delta: Delta | null }[];
}

/** A minute a game more ice than the chosen day's line gave him: a role, not a rounding. */
export const MORE_ICE_SECONDS = 60;

/** The gains that wear the wash: the medal on the best pickups, as the planner's list gives three. */
export const TOP_GAINS = 3;

/** ESPN spells its statuses out; the tag wears Yahoo's short forms for both platforms. */
export const INJURY_LABELS: Readonly<Record<string, string>> = {
  DAY_TO_DAY: 'DTD',
  OUT: 'O',
  INJURY_RESERVE: 'IR',
  SUSPENSION: 'SUSP',
};

export function toiNow(row: ScoutRow): string {
  return formatToi(toiPerGame(row.line));
}

/** The change in a category since the day, in the category's own precision and sense. */
export function deltaStat(row: ScoutRow, key: ScoringStatKey): Delta | null {
  if (!row.then || !row.scout.thenProjected.has(key)) {
    return null;
  }
  const now = statOf(row.line, key);
  const then = statOf(row.then, key);
  if (now === null || then === null) {
    return null;
  }
  const change = now - then;
  if (key === 'toi') {
    return { text: formatIceChange(change), dir: direction(change, MORE_ICE_SECONDS) };
  }
  const delta = signed(change, statDigits(key, now));
  // Fewer goals against is the better way; the colour follows the sense of the stat.
  return LOWER_IS_BETTER_SCORING_STAT_KEYS.has(key) ? flipped(delta) : delta;
}

/** Whether the row is a player the user could pick up: one the league has available. */
export function pickable(row: ScoutRow): boolean {
  return row.scout.owner === null;
}

export function onWaivers(row: ScoutRow): boolean {
  return row.player.availability === 'WAIVERS';
}

/**
 * The mark a pickable row wears: "Waivers" only, since a claim changes what the reader does
 * next. A free agent wears none: on a list that also holds taken players, the taken ones step
 * back a tone and carry their team's name, which already sets the free apart, and a green "FA"
 * on top of that was a third saying of the same thing.
 */
export function availabilityTag(row: ScoutRow): string | null {
  return pickable(row) && onWaivers(row) ? 'Waivers' : null;
}

/** Where today's lineup page lists him, `F2 · PP1`; null when it gives him no role. */
export function lineupTag(row: ScoutRow): string | null {
  return listingLabel(row.scout.lineup);
}

/**
 * The platform's injury status in a few letters, `IR` or `DTD`, with whether it keeps him out;
 * null for a healthy player. An injured player is usually off the lineup page too, so without
 * this his row said nothing at all about why a top-six forward carries no role.
 */
export function injuryTag(row: ScoutRow): { label: string; out: boolean } | null {
  const status = row.scout.injuryStatus?.trim().toUpperCase();
  if (!status) {
    return null;
  }
  return { label: INJURY_LABELS[status] ?? status, out: OUT_STATUSES.has(status) };
}

/**
 * Who holds him, for a list of more than the wire: the team's name, the user's own included.
 * It read "Mine" there once, and "Mine" beside a column of team names looked like one more
 * team; the template marks the user's own by look instead.
 */
export function ownerTag(row: ScoutRow): string {
  return row.scout.owner?.teamName ?? 'FA';
}

export function isNil(stat: LineStat): boolean {
  return stat.value === NO_RATE || Number(stat.value) === 0;
}

/**
 * A change written with its sign to so many decimals. One that rounds to nothing is a bare "0" in
 * the flat tone: a figure that was measured and did not move. It was written as nothing until
 * 2026-11-19, which left a blank saying either that or "there is no line to compare with", two
 * different things a reader cannot tell apart; now only the second is blank (Alexander,
 * 2026-11-19). The nought carries no sign and no decimals, in every column, because it is a state
 * and not a measurement: "0.00" under a z-score reads as a change too small to print.
 */
export function signed(change: number, digits: number): Delta {
  const text = change.toFixed(digits);
  if (Number(text) === 0) {
    return { text: '0', dir: 'flat' };
  }
  return { text: change > 0 ? `+${text}` : text, dir: change > 0 ? 'up' : 'down' };
}

/** Which way a change points once it is past the smallest worth colouring. */
export function direction(change: number, least: number): Delta['dir'] {
  if (Math.abs(change) < least) {
    return 'flat';
  }
  return change > 0 ? 'up' : 'down';
}

export function flipped(delta: Delta): Delta {
  const dir = { up: 'down', down: 'up', flat: 'flat' } as const;
  return { text: delta.text, dir: dir[delta.dir] };
}

/** The decimals a category's change is written to: a rate's own, else one, none past a hundred. */
export function statDigits(key: ScoringStatKey, now: number): number {
  const rates: readonly string[] = RATE_STAT_KEYS;
  if (rates.includes(key)) {
    return DEFAULT_DECIMAL_SETTINGS[key];
  }
  return Math.abs(now) >= 100 ? 0 : 1;
}

/** Seconds as m:ss, the way ice time is printed on a game sheet. */
export function formatIce(seconds: number): string {
  const whole = Math.round(Math.abs(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = String(whole % 60).padStart(2, '0');
  return `${seconds < 0 ? '-' : ''}${minutes}:${rest}`;
}

/** A change in ice, signed: "+6:00", "-1:30"; a bare "0" for none, as {@link signed} writes it. */
export function formatIceChange(seconds: number): string {
  if (Math.round(seconds) === 0) {
    return '0';
  }
  return seconds > 0 ? `+${formatIce(seconds)}` : formatIce(seconds);
}
