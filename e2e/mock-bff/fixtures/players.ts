import type { GoalieResponse } from '../../../src/app/api/models/goalie-response';
import type { PlayerProjection } from '../../../src/app/api/models/player-projection';
import type { SkaterResponse } from '../../../src/app/api/models/skater-response';
import { between, pick, round, seeded } from '../random.ts';

/**
 * The player pool: about a thousand skaters and a hundred goalies, made up from a fixed seed, so
 * the editor, the draft board and the scouting pages have tables as long as the real ones.
 *
 * The names are synthetic on purpose: a first name from a short list and a surname built from
 * syllables no NHL roster uses. The repo is public; nothing here describes a real person. The
 * clubs are the NHL's own abbreviations, which name clubs, not people.
 */
export const CLUBS = [
  'ANA',
  'BOS',
  'BUF',
  'CAR',
  'CBJ',
  'CGY',
  'CHI',
  'COL',
  'DAL',
  'DET',
  'EDM',
  'FLA',
  'LAK',
  'MIN',
  'MTL',
  'NJD',
  'NSH',
  'NYI',
  'NYR',
  'OTT',
  'PHI',
  'PIT',
  'SEA',
  'SJS',
  'STL',
  'TBL',
  'TOR',
  'UTA',
  'VAN',
  'VGK',
  'WPG',
  'WSH',
] as const;

export const SKATER_COUNT = 1000;
export const GOALIE_COUNT = 100;

const FIRST_NAMES = [
  'Aleks',
  'Bram',
  'Cass',
  'Dario',
  'Emil',
  'Fenn',
  'Gus',
  'Hale',
  'Ivo',
  'Jory',
  'Kai',
  'Lorne',
  'Mats',
  'Nils',
  'Oren',
  'Pell',
  'Quin',
  'Rasmo',
  'Sten',
  'Tavi',
  'Ulf',
  'Vale',
  'Wes',
  'Yann',
] as const;

const SYLLABLES = [
  'bar',
  'cor',
  'dal',
  'fen',
  'gar',
  'hol',
  'jur',
  'kel',
  'lom',
  'mar',
  'nor',
  'pel',
  'quor',
  'ros',
  'sel',
  'tor',
  'ul',
  'var',
  'wen',
  'zan',
  'bek',
  'dri',
  'tav',
  'mok',
] as const;

const SUFFIXES = [
  'sky',
  'ov',
  'son',
  'berg',
  'ley',
  'ard',
  'strom',
  'ette',
  'ine',
  'wick',
] as const;

function surname(random: () => number): string {
  const word = pick(random, SYLLABLES) + pick(random, SYLLABLES) + pick(random, SUFFIXES);
  return word.charAt(0).toUpperCase() + word.slice(1);
}

type Position = 'LW' | 'C' | 'RW' | 'D';

function positionsFor(random: () => number): Position[] {
  const roll = random();
  if (roll < 0.3) {
    return random() < 0.2 ? ['C', 'LW'] : ['C'];
  }
  if (roll < 0.5) {
    return random() < 0.2 ? ['LW', 'RW'] : ['LW'];
  }
  if (roll < 0.7) {
    return random() < 0.15 ? ['C', 'RW'] : ['RW'];
  }
  return ['D'];
}

/** The first skater id; goalies start at `GOALIE_ID_BASE`. Far from any real id range. */
export const SKATER_ID_BASE = 9_100_001;
export const GOALIE_ID_BASE = 9_900_001;

function buildSkaters(): SkaterResponse[] {
  const random = seeded(20_262_027);
  const names = new Set<string>();
  const skaters: SkaterResponse[] = [];
  for (let index = 0; index < SKATER_COUNT; index++) {
    let name = '';
    do {
      name = `${pick(random, FIRST_NAMES)} ${surname(random)}`;
    } while (names.has(name));
    names.add(name);
    const positions = positionsFor(random);
    const defence = positions[0] === 'D';
    const centre = positions.includes('C');
    // Most of a pool is depth: talent skews low, as it does in a real one.
    const talent = random() ** 1.8;
    const gp = between(random, 18, 82);
    const toiPerGame = Math.round((defence ? 960 : 720) + talent * (defence ? 540 : 480));
    const goals = Math.round(gp * (defence ? 0.02 + 0.16 * talent : 0.05 + 0.5 * talent));
    const assists = Math.round(gp * (defence ? 0.08 + 0.55 * talent : 0.08 + 0.62 * talent));
    const ppg = Math.round(goals * (0.15 + 0.2 * random()));
    const ppa = Math.round(assists * (0.2 + 0.2 * random()));
    const shg = talent > 0.5 ? between(random, 0, 3) : between(random, 0, 1);
    const sha = between(random, 0, 2);
    const sog = Math.max(
      goals,
      Math.round(goals / (0.07 + 0.08 * random())) + between(random, 5, 40),
    );
    const fw = centre ? Math.round(gp * (6 + 10 * talent)) : between(random, 0, 12);
    const fl = centre ? Math.round(fw * (0.8 + 0.4 * random())) : between(random, 0, 12);
    skaters.push({
      id: SKATER_ID_BASE + index,
      name,
      positions,
      teamAbbrev: CLUBS[index % CLUBS.length],
      sweaterNumber: between(random, 2, 98),
      stats: {
        scoring: {
          goals,
          assists,
          points: goals + assists,
          plusMinus: between(random, -24, 30),
          pim: between(random, 2, 90),
          ppg,
          ppa,
          ppp: ppg + ppa,
          shg,
          sha,
          shp: shg + sha,
          stpg: ppg + shg,
          stpa: ppa + sha,
          stp: ppg + shg + ppa + sha,
          gwg: Math.round(goals * (0.1 + 0.1 * random())),
          hatTricks: goals > 30 ? between(random, 0, 2) : 0,
          sog,
          shPct: sog ? round((goals / sog) * 100, 1) : 0,
          fw,
          fl,
          hits: between(random, 8, 260),
          blocks: defence ? between(random, 50, 190) : between(random, 6, 70),
          defPoints: defence ? goals + assists : 0,
          shifts: gp * between(random, 18, 28),
          toi: gp * toiPerGame,
        },
        utility: { gp, toiPerGame },
      },
    });
  }
  return skaters;
}

function buildGoalies(): GoalieResponse[] {
  const random = seeded(84);
  const goalies: GoalieResponse[] = [];
  for (let index = 0; index < GOALIE_COUNT; index++) {
    const talent = random() ** 1.4;
    // Two to four goalies a club: the first of each club carries the crease.
    const starter = index < CLUBS.length;
    const gp = starter ? between(random, 48, 66) : between(random, 4, 34);
    const gs = Math.max(0, gp - between(random, 0, 3));
    const w = Math.round(gs * (0.32 + 0.3 * talent));
    const otl = Math.round(gs * 0.1);
    const l = Math.max(0, gs - w - otl);
    const sa = gs * between(random, 25, 31);
    const svPct = round(0.885 + 0.035 * talent, 3);
    const sv = Math.round(sa * svPct);
    const ga = sa - sv;
    const toi = gp * between(random, 3300, 3600);
    goalies.push({
      id: GOALIE_ID_BASE + index,
      name: `${pick(random, FIRST_NAMES)} ${surname(random)}`,
      teamAbbrev: CLUBS[index % CLUBS.length],
      sweaterNumber: between(random, 1, 99),
      stats: {
        scoring: {
          gs,
          w,
          l,
          otl,
          sho: starter ? between(random, 0, 6) : between(random, 0, 1),
          sa,
          sv,
          ga,
          gaa: toi ? round((ga * 3600) / toi, 2) : 0,
          svPct,
          winPct: gs ? round(w / gs, 3) : 0,
          toi,
        },
        utility: { gp },
      },
    });
  }
  return goalies;
}

export const SKATERS: readonly SkaterResponse[] = buildSkaters();
export const GOALIES: readonly GoalieResponse[] = buildGoalies();

/** Every player's line as a projection row: what a board seeded from last season holds. */
export function lastSeasonRows(): PlayerProjection[] {
  return [
    ...SKATERS.map((skater): PlayerProjection => ({
      playerId: skater.id,
      type: 'skater',
      stats: {
        scoring: { ...skater.stats.scoring },
        utility: { ...skater.stats.utility },
      },
    })),
    ...GOALIES.map((goalie): PlayerProjection => ({
      playerId: goalie.id,
      type: 'goalie',
      stats: {
        scoring: { ...goalie.stats.scoring },
        utility: { ...goalie.stats.utility },
      },
    })),
  ];
}

/**
 * The model's line: last season's, nudged by a seeded factor and set to a full 84 games, so a
 * board on the AI preset differs from one on last season wherever a page compares the two.
 */
export function modelRows(): PlayerProjection[] {
  const random = seeded(7);
  return lastSeasonRows().map((row) => {
    const factor = 0.85 + 0.3 * random();
    const scoring: Record<string, number> = {};
    for (const [key, value] of Object.entries(row.stats.scoring)) {
      scoring[key] = ['shPct', 'svPct', 'gaa', 'winPct'].includes(key)
        ? value
        : round(value * factor, 1);
    }
    const utility: Record<string, number> = { ...row.stats.utility };
    utility['gp'] =
      row.type === 'skater' ? Math.min(84, Math.round((utility['gp'] ?? 0) * 1.05)) : utility['gp'];
    return { playerId: row.playerId, type: row.type, stats: { scoring, utility } };
  });
}

/** The first few skaters of the pool are marked as rookies, so the rookie badge is drawn. */
export const ROOKIE_IDS: readonly number[] = SKATERS.filter((_, index) => index % 37 === 5).map(
  (skater) => skater.id,
);

/** A handful of players are out, so the injury marks are drawn. */
export const INJURED = SKATERS.filter((_, index) => index % 53 === 7).map((skater, index) => ({
  playerId: skater.id,
  status: index % 3 === 0 ? 'IR' : index % 3 === 1 ? 'DTD' : 'O',
  bodyPart: index % 2 === 0 ? 'Lower Body' : 'Upper Body',
}));

export function playerName(id: number): string {
  return (
    SKATERS.find((skater) => skater.id === id)?.name ??
    GOALIES.find((goalie) => goalie.id === id)?.name ??
    `Player ${id}`
  );
}
