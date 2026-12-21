/**
 * Who the tables' search box lists and keeps, free of any framework: Angular's
 * `PlayerPickerComponent` and React's `PlayerPicker` run the same rules.
 */

/** What the picker needs to know of a player to list him. */
export interface PickablePlayer {
  readonly id: number;
  readonly name: string;
  readonly teamAbbrev?: string | null;
}

/** Enough to find anyone by a few letters, without a list so long it stops being a shortlist. */
export const MAX_OPTIONS = 50;

/** Lower case with the accents taken off, so "toth" finds Tóth and "stutzle" finds Stützle. */
function folded(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Whether a name holds the typed term, by the same rule the picker lists names by. */
export function nameMatches(name: string, term: string): boolean {
  const wanted = folded(term.trim());
  return !wanted || folded(name).includes(wanted);
}

/**
 * Which rows a table shows by name: only the picked players while any are picked, and otherwise
 * those whose name holds the typed term. While players are picked the term is only a search for
 * the next one, so typing it must not narrow the table away from the ones already chosen.
 */
export function matchesPlayerFilter(
  playerId: number,
  name: string,
  term: string,
  picked: ReadonlySet<number>,
): boolean {
  return picked.size > 0 ? picked.has(playerId) : nameMatches(name, term);
}
