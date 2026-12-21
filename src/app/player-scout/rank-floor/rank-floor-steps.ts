// The rank floor's ladder, framework-free so React's port of the pill reads the same code
// (docs/REACT-MIGRATION.md): moved here from rank-floor.ts as it was, which re-exports it.

/**
 * The depths the menu offers as one press, shallow to deep. A wire is scouted deeper than a
 * league rosters: the players worth finding there sit below everything already held, so the
 * ladder runs past the rostered depth rather than stopping at it.
 */
export const RANK_FLOOR_STEPS = [100, 200, 300, 500] as const;
