import { Projection, ScoringType, StatWeights } from '../models/projection.model';
import { RATE_STAT_KEYS, ScoringStatKey, SKATER_SCORING_STAT_KEYS } from '../models/stat-key.model';
import { DEFAULT_DECIMAL_SETTINGS } from '../draft-projection/projection-settings-section/model';
import { STAT_FULL_NAMES, STAT_LABELS } from '../pipes/stat-names';
import { RosterSlots } from '../api/models/roster-slots';

const SKATER_STAT_KEY_SET: ReadonlySet<string> = new Set(SKATER_SCORING_STAT_KEYS);

export interface LeagueProjectionColumn {
  key: string;
  label: string;
  tooltip: string | null;
  /** Decimals for the aggregated cell value shown in the table. */
  decimals: number;
  /** Decimals for the per-player raw values listed when a row is expanded. */
  rawDecimals: number;
  /**
   * Points awarded per unit of this stat in a points league — the multiplier behind the cell
   * values. Null for category/roto leagues (where the basis is a z-score, not a point value)
   * and for position columns.
   */
  weight: number | null;
}

export interface LeagueProjectionContributor {
  name: string;
  value: number;
}

/**
 * One drafted player, as a row under an expanded team in the category breakdown. In that mode a
 * player contributes to *every* category, so listing them per column would repeat the same names
 * across the row — a player row keeps each of them exactly once and lets you read their whole line.
 */
export interface LeagueProjectionRosterRow {
  name: string;
  /** The NHL club he plays for, for the crest beside his name; absent where the source has none. */
  team?: string | null;
  /** The positions he is eligible at, in lineup order; absent where the source does not say. */
  positions?: readonly string[];
  /** The player's overall projected value (fantasy points or z-score), matching the team total's basis. */
  total: number;
  /** Raw stat value per category key; null where the stat doesn't apply to this player (a goalie has no hits). */
  values: Record<string, number | null>;
  /**
   * The player's direction-adjusted contribution per category key (higher is always better, mirroring
   * how the team rows aggregate and sort) — used to order the roster when the table is sorted on a
   * category column. Null where the stat doesn't apply, so those players sort to the bottom.
   */
  contributions: Record<string, number | null>;
  /**
   * His contribution per category key over every game he plays, as `contributions` is over the
   * games his lineup starts him in. Absent where everyone counts in full (a draft).
   */
  fullContributions?: Record<string, number | null>;
  /**
   * The injured-reserve or not-active slot he is parked in today (IR, IR+, IR-LT, IR-NR or NA),
   * which holds a player without taking a roster spot. Absent for a player in neither, and where
   * the source has no such slots (a draft).
   */
  reserveSlot?: string | null;
  /**
   * False for a player outside the team's best, as many as its roster holds, whom its lineups are
   * not picked from and who so counts for nothing. Absent where everyone counts (a draft).
   */
  counted?: boolean;
  /**
   * What he would be worth had his lineup started him in every game he plays, where `total` is
   * only the games it does. Absent where everyone counts (a draft).
   */
  fullValue?: number;
}

export interface LeagueProjectionTeamRow {
  teamId: string;
  name: string;
  mine: boolean;
  total: number;
  /** Aggregated value per column key (weighted/z contribution for categories, summed score for positions). */
  values: Record<string, number>;
  /**
   * What the team would score were every player it holds started in every game he plays, the ones
   * it does not count included. Absent where everyone counts in full (a draft).
   */
  fullTotal?: number;
  /** The category cells on the `fullTotal` footing; no position cells. Absent likewise. */
  fullValues?: Record<string, number>;
  /** The team's drafted players, best first — the rows shown when a category-mode team is expanded. */
  roster: LeagueProjectionRosterRow[];
  /** Per position column key (incl. BN): the players assigned to that slot, sorted by projected value. */
  positionPlayers: Record<string, LeagueProjectionContributor[]>;
}

export interface LeagueProjectionData {
  categoryColumns: LeagueProjectionColumn[];
  positionColumns: LeagueProjectionColumn[];
  teams: LeagueProjectionTeamRow[];
}

export interface LeagueProjectionPlayer {
  name: string;
  /** Overall projected value (fantasy points or z-score, matching the league's scoring type). */
  score: number;
  projection: Projection;
  /** Eligible position codes (C/LW/RW/D for skaters, G for goalies). */
  positions: string[];
  /** Per active category key: this player's weighted/z contribution to their overall score. */
  contributions: Record<string, number>;
}

export interface LeagueProjectionTeamInput {
  id: string;
  name: string;
  mine: boolean;
  playerIds: number[];
}

interface AssignablePlayer {
  playerId: number;
  name: string;
  score: number;
  isGoalie: boolean;
  positions: ReadonlySet<string>;
}

interface SlotDef {
  key: keyof RosterSlots;
  col: string;
  label: string;
  full: string;
}

const BENCH_COL = 'BN';

/**
 * Starting (counting) lineup slots, in display and placement-priority order. Forwards read
 * left-to-right as they line up on the ice — LW, C, RW — then the forward flex slots, narrowest
 * first (W, F), then D, Util, G (named positions before Util). Reordering only shifts which slot a
 * dual-eligible player is shown under; the maximum-matching in {@link assignRosterSlots} still
 * starts the same set of players.
 */
const STARTING_SLOT_DEFS: SlotDef[] = [
  { key: 'lw', col: 'LW', label: 'LW', full: 'Left Wing' },
  { key: 'c', col: 'C', label: 'C', full: 'Center' },
  { key: 'rw', col: 'RW', label: 'RW', full: 'Right Wing' },
  { key: 'w', col: 'W', label: 'W', full: 'Wing' },
  { key: 'f', col: 'F', label: 'F', full: 'Forward' },
  { key: 'd', col: 'D', label: 'D', full: 'Defense' },
  { key: 'util', col: 'UTIL', label: 'Util', full: 'Utility' },
  { key: 'g', col: 'G', label: 'G', full: 'Goalie' },
];

function slotEligible(def: SlotDef, player: AssignablePlayer): boolean {
  switch (def.key) {
    case 'c':
      return !player.isGoalie && player.positions.has('C');
    case 'lw':
      return !player.isGoalie && player.positions.has('LW');
    case 'rw':
      return !player.isGoalie && player.positions.has('RW');
    case 'w':
      return !player.isGoalie && (player.positions.has('LW') || player.positions.has('RW'));
    case 'f':
      return (
        !player.isGoalie &&
        (player.positions.has('C') || player.positions.has('LW') || player.positions.has('RW'))
      );
    case 'd':
      return !player.isGoalie && player.positions.has('D');
    case 'util':
      return !player.isGoalie;
    case 'g':
      return player.isGoalie;
    default:
      return false;
  }
}

function isFlexSlot(def: SlotDef): boolean {
  return def.key === 'w' || def.key === 'f';
}

/**
 * Places a team's drafted players into its league roster slots so each player counts once and the
 * weakest players end up on the bench.
 *
 * Two phases. First, players are matched best-first to the *named* starting slots (C/LW/RW/D/G) and
 * the forward flex slots (W, then F) as a maximum-weight bipartite matching with augmenting
 * reassignment — so a dual-position player yields a named slot to a single-position player when that
 * lets more of the roster start, a wing takes W before F, and the best eligible player fills each
 * named slot. A forward flex slot holding a better player than a named slot he could fill swaps the
 * two, so the flex keeps the marginal starter. Whoever is left over (couldn't claim a slot) fills the
 * Util flex best-first (skaters only); the rest fall to the bench. Filling Util from the leftovers,
 * rather than folding it into the matching, keeps the strongest players in their named slots and
 * leaves the marginal starter in Util — which is how a manager reads the lineup.
 */
function assignRosterSlots(
  players: AssignablePlayer[],
  rosterSlots: RosterSlots,
): { byCol: Map<string, AssignablePlayer[]>; bench: AssignablePlayer[] } {
  const namedSlots: SlotDef[] = [];
  for (const def of STARTING_SLOT_DEFS) {
    if (def.key === 'util') {
      continue;
    }
    for (let index = 0; index < rosterSlots[def.key]; index++) {
      namedSlots.push(def);
    }
  }

  const ordered = [...players].sort(
    (first, second) => second.score - first.score || first.playerId - second.playerId,
  );
  const slotToPlayer: (number | null)[] = namedSlots.map(() => null);
  const playerToSlot: (number | null)[] = ordered.map(() => null);

  const tryAssign = (playerIndex: number, visited: boolean[]): boolean => {
    for (let slot = 0; slot < namedSlots.length; slot++) {
      if (visited[slot] || !slotEligible(namedSlots[slot], ordered[playerIndex])) {
        continue;
      }
      visited[slot] = true;
      const occupant = slotToPlayer[slot];
      if (occupant === null || tryAssign(occupant, visited)) {
        slotToPlayer[slot] = playerIndex;
        playerToSlot[playerIndex] = slot;
        return true;
      }
    }
    return false;
  };

  ordered.forEach((_player, index) => {
    tryAssign(
      index,
      namedSlots.map(() => false),
    );
  });

  // Ranks are indices into `ordered`, best first, so a lower index is the better player.
  let swapped = true;
  while (swapped) {
    swapped = false;
    for (let flexSlot = 0; flexSlot < namedSlots.length; flexSlot++) {
      const flexPlayer = slotToPlayer[flexSlot];
      if (!isFlexSlot(namedSlots[flexSlot]) || flexPlayer === null) {
        continue;
      }
      for (let namedSlot = 0; namedSlot < namedSlots.length; namedSlot++) {
        const namedPlayer = slotToPlayer[namedSlot];
        if (
          isFlexSlot(namedSlots[namedSlot]) ||
          namedPlayer === null ||
          namedPlayer < flexPlayer ||
          !slotEligible(namedSlots[namedSlot], ordered[flexPlayer]) ||
          !slotEligible(namedSlots[flexSlot], ordered[namedPlayer])
        ) {
          continue;
        }
        slotToPlayer[namedSlot] = flexPlayer;
        slotToPlayer[flexSlot] = namedPlayer;
        playerToSlot[flexPlayer] = namedSlot;
        playerToSlot[namedPlayer] = flexSlot;
        swapped = true;
        break;
      }
    }
  }

  const byCol = new Map<string, AssignablePlayer[]>();
  const leftover: AssignablePlayer[] = [];
  ordered.forEach((player, index) => {
    const slot = playerToSlot[index];
    if (slot === null) {
      leftover.push(player);
      return;
    }
    const col = namedSlots[slot].col;
    const list = byCol.get(col) ?? [];
    list.push(player);
    byCol.set(col, list);
  });

  // Leftovers stay in descending-score order; the best eligible skaters take the Util flex.
  const utilPlayers: AssignablePlayer[] = [];
  const bench: AssignablePlayer[] = [];
  for (const player of leftover) {
    if (!player.isGoalie && utilPlayers.length < rosterSlots.util) {
      utilPlayers.push(player);
    } else {
      bench.push(player);
    }
  }
  if (utilPlayers.length > 0) {
    byCol.set('UTIL', utilPlayers);
  }

  return { byCol, bench };
}

/**
 * One category column, by its stat key. Exported because a league totalled by the BFF comes back
 * as bare keys — how a column is written is the web's business, and there must be one answer to
 * it however the numbers were reached.
 */
export function categoryColumnFor(
  key: ScoringStatKey,
  scoringType: ScoringType,
  weight: number | null,
): LeagueProjectionColumn {
  const isPoints = scoringType === 'points';
  return {
    key,
    label: STAT_LABELS[key],
    tooltip: STAT_FULL_NAMES[key] === STAT_LABELS[key] ? null : STAT_FULL_NAMES[key],
    decimals: isPoints ? 1 : 2,
    rawDecimals: (RATE_STAT_KEYS as readonly string[]).includes(key)
      ? DEFAULT_DECIMAL_SETTINGS[key]
      : 0,
    weight: isPoints ? weight : null,
  };
}

function categoryColumnsFor(
  activeScoringColumns: readonly ScoringStatKey[],
  scoringType: ScoringType,
  statWeights: Partial<StatWeights> | null,
): LeagueProjectionColumn[] {
  return activeScoringColumns.map((key) =>
    categoryColumnFor(key, scoringType, statWeights?.[key] ?? null),
  );
}

/**
 * One lineup column, by its slot key (`LW`, `C`, `RW`, `W`, `F`, `D`, `UTIL`, `G`, `BN`). Exported for the
 * same reason as {@link categoryColumnFor}: the BFF names the slots, the web names the columns.
 */
export function positionColumnFor(key: string): LeagueProjectionColumn {
  const def = STARTING_SLOT_DEFS.find((slot) => slot.col === key);
  return {
    key,
    label: def?.label ?? 'BN',
    tooltip: def?.full ?? 'Bench',
    decimals: 1,
    rawDecimals: 1,
    weight: null,
  };
}

function positionColumnsFor(
  rosterSlots: RosterSlots,
  includeBench: boolean,
): LeagueProjectionColumn[] {
  const columns: LeagueProjectionColumn[] = STARTING_SLOT_DEFS.filter(
    (def) => rosterSlots[def.key] > 0,
  ).map((def) => positionColumnFor(def.col));
  if (includeBench) {
    columns.push(positionColumnFor(BENCH_COL));
  }
  return columns;
}

/**
 * Aggregates the drafted rosters into a league-wide comparison. Each category cell holds the team's
 * weighted-points (or z-score) contribution for that stat, so a row's category cells sum to its
 * overall total. Each position cell holds the summed value of the players assigned to that roster
 * slot ({@link assignRosterSlots} places every player exactly once, weakest on the bench), so the
 * position cells likewise sum to the total. Teams come back sorted by total; the table re-sorts on demand.
 */
export function buildLeagueProjection(
  teams: LeagueProjectionTeamInput[],
  playersById: Map<number, LeagueProjectionPlayer>,
  activeScoringColumns: readonly ScoringStatKey[],
  rosterSlots: RosterSlots,
  scoringType: ScoringType,
  statWeights: Partial<StatWeights> | null,
): LeagueProjectionData {
  const categoryColumns = categoryColumnsFor(activeScoringColumns, scoringType, statWeights);

  interface PartialTeamRow {
    teamId: string;
    name: string;
    mine: boolean;
    total: number;
    values: Record<string, number>;
    roster: LeagueProjectionRosterRow[];
    byCol: Map<string, AssignablePlayer[]>;
    bench: AssignablePlayer[];
  }

  const partials: PartialTeamRow[] = teams.map((team) => {
    const players = team.playerIds
      .map((id) => {
        const player = playersById.get(id);
        return player ? { id, player } : null;
      })
      .filter((entry) => entry !== null);

    const total = players.reduce((sum, entry) => sum + entry.player.score, 0);

    // A category cell aggregates only the players the stat applies to — a goalie contributes no
    // hits, a skater no saves — so each column sums over its own side of the roster.
    const values: Record<string, number> = {};
    for (const column of categoryColumns) {
      const key = column.key;
      const wantsSkater = SKATER_STAT_KEY_SET.has(key);
      values[key] = players
        .filter((entry) => (entry.player.projection.type === 'skater') === wantsSkater)
        .reduce((sum, entry) => sum + (entry.player.contributions[key] ?? 0), 0);
    }

    const roster: LeagueProjectionRosterRow[] = players
      .map((entry) => {
        const isSkater = entry.player.projection.type === 'skater';
        const scoring = entry.player.projection.stats.scoring as Record<string, number>;
        const rosterValues: Record<string, number | null> = {};
        const rosterContributions: Record<string, number | null> = {};
        for (const column of categoryColumns) {
          const applies = SKATER_STAT_KEY_SET.has(column.key) === isSkater;
          rosterValues[column.key] = applies ? (scoring[column.key] ?? 0) : null;
          rosterContributions[column.key] = applies
            ? (entry.player.contributions[column.key] ?? 0)
            : null;
        }
        return {
          name: entry.player.name,
          total: entry.player.score,
          values: rosterValues,
          contributions: rosterContributions,
        };
      })
      .sort((first, second) => second.total - first.total);

    const assignables: AssignablePlayer[] = players.map((entry) => ({
      playerId: entry.id,
      name: entry.player.name,
      score: entry.player.score,
      isGoalie: entry.player.projection.type === 'goalie',
      positions: new Set(entry.player.positions),
    }));
    const { byCol, bench } = assignRosterSlots(assignables, rosterSlots);

    return {
      teamId: team.id,
      name: team.name,
      mine: team.mine,
      total,
      values,
      roster,
      byCol,
      bench,
    };
  });

  const includeBench = rosterSlots.bn > 0 || partials.some((partial) => partial.bench.length > 0);
  const positionColumns = positionColumnsFor(rosterSlots, includeBench);

  const teamRows: LeagueProjectionTeamRow[] = partials.map((partial) => {
    const positionPlayers: Record<string, LeagueProjectionContributor[]> = {};
    for (const column of positionColumns) {
      const assigned =
        column.key === BENCH_COL ? partial.bench : (partial.byCol.get(column.key) ?? []);
      const contributors = [...assigned]
        .sort((first, second) => second.score - first.score || first.playerId - second.playerId)
        .map((player) => ({ name: player.name, value: player.score }));
      positionPlayers[column.key] = contributors;
      partial.values[column.key] = contributors.reduce((sum, entry) => sum + entry.value, 0);
    }

    return {
      teamId: partial.teamId,
      name: partial.name,
      mine: partial.mine,
      total: partial.total,
      values: partial.values,
      roster: partial.roster,
      positionPlayers,
    };
  });

  teamRows.sort((first, second) => second.total - first.total);

  return { categoryColumns, positionColumns, teams: teamRows };
}
