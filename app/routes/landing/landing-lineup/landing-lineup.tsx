import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_DECIMAL_SETTINGS } from '../../../../src/app/draft-projection/projection-settings-section/model';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_STAT_WEIGHTS,
} from '../../../../src/app/draft-projection/projection-defaults';
import {
  changedSlots,
  fillLineup,
  LINEUP_SLOTS,
  LINEUP_WEIGHT_KEYS,
  type LineupRow,
} from '../../../../src/app/landing/landing-lineup/lineup';
import type { Player } from '../../../../src/app/models/player.model';
import type { ScoringType } from '../../../../src/app/models/projection.model';
import type { ScoringStatKey } from '../../../../src/app/models/stat-key.model';
import { STAT_LABELS } from '../../../../src/app/pipes/stat-names';
import { ProjectionCalculation } from '../../../../src/app/services/projection-calculation';
import { ProjectionRanking } from '../../../../src/app/services/projection-ranking';
import { parseDecimalInput } from '../../../../src/app/shared/decimal-input';
import { ownLine } from '../../../../src/app/shared/pool-line';
import { useBoundValue } from '../../../shared/bound-value';
import { moduleClasses } from '../../../shared/class-names';
import { ErrorState } from '../../../shared/error-state/error-state';
import { PositionChips } from '../../../shared/position-chips/position-chips';
import { useLandingPlayers } from '../landing-players';
import styles from './landing-lineup.module.css';

const cx = moduleClasses(styles);

const ranking = new ProjectionRanking(new ProjectionCalculation());

/** How many of the weighted figures a skater's line names: what fits beside the name. */
const LINE_FIGURES = 4;

/** How long a slot whose player changed keeps its highlight: long enough to be noticed, not read. */
export const HIGHLIGHT_HOLD_MS = 1600;

const EMPTY_LINEUP: readonly LineupRow[] = LINEUP_SLOTS.map((slot) => ({
  slot,
  player: null,
  score: null,
  gp: null,
}));

const NO_SLOTS: ReadonlySet<number> = new Set();

/**
 * The lineup card in the landing page's first viewport: Angular's `<app-landing-lineup>`. Seven
 * slots filled from the live player pool by the visitor's own scoring, refilled the moment a
 * weight or the league type changes.
 *
 * It is the page's proof rather than its editor: the full editor sits below it. The ranking is the
 * editor's own (`ProjectionRanking`), over every player's real line, so a slot shows what the
 * editor's first rows would, and the eight weights are the ones the card draws, so nothing scores
 * that the visitor cannot see.
 */
export function LandingLineup({ className }: { readonly className?: string }) {
  const { players, isLoading, error, reload } = useLandingPlayers();
  const [scoringType, setScoringType] = useState<ScoringType>('points');
  const [weights, setWeights] = useState<Record<ScoringStatKey, number>>({
    ...DEFAULT_STAT_WEIGHTS,
  });
  /** True until a pool has arrived: the rows then draw their waiting state, prerendered too. */
  const pending = players.length === 0;

  const playersById = useMemo(
    () => new Map<number, Player>(players.map((player) => [player.id, player])),
    [players],
  );
  const ranked = useMemo(
    () =>
      ranking.rankOverall({
        projections: players.map(ownLine),
        scoringType,
        statWeights: weights,
        activeScoringColumns: new Set(LINEUP_WEIGHT_KEYS),
        leagueSize: DEFAULT_LEAGUE_SIZE,
        rosterSlots: DEFAULT_ROSTER_SLOTS,
        minGoalieGames: DEFAULT_MIN_GOALIE_GAMES,
        decimalSettings: DEFAULT_DECIMAL_SETTINGS,
      }),
    [players, scoringType, weights],
  );
  const lineup = useMemo(
    () => fillLineup(ranked, playersById, scoringType),
    [ranked, playersById, scoringType],
  );
  const changed = useChangedSlots(lineup);

  return (
    <app-landing-lineup className={className ? `${styles['host']} ${className}` : styles['host']}>
      <section className={cx('lineup')} aria-labelledby="lineup-heading">
        <div className={cx('lineup-head')}>
          <h2 id="lineup-heading" className={cx('lineup-title')}>
            Best lineup by your scoring
          </h2>
          <div className={cx('segmented')} role="group" aria-label="League type">
            <button
              type="button"
              aria-pressed={scoringType === 'points'}
              onClick={() => setScoringType('points')}
            >
              Points
            </button>
            <button
              type="button"
              aria-pressed={scoringType === 'category'}
              onClick={() => setScoringType('category')}
            >
              Category
            </button>
          </div>
        </div>

        <div className={cx('lineup-weights')} role="group" aria-label="Point values">
          {LINEUP_WEIGHT_KEYS.map((key) => (
            <WeightField
              key={key}
              statKey={key}
              weight={weights[key]}
              onWeight={(weight) => setWeights((current) => ({ ...current, [key]: weight }))}
            />
          ))}
        </div>

        {error ? (
          <ErrorState
            title="Couldn't load the player pool"
            message="We couldn't load the players. Check your connection and try again."
            error={error}
            onRetry={reload}
          />
        ) : (
          <table className={cx('lineup-table', pending && 'lineup-table--pending')}>
            <thead>
              <tr>
                <th className={cx('col-slot')} scope="col">
                  Slot
                </th>
                <th className={cx('col-player')} scope="col">
                  Player
                </th>
                <th className={cx('col-num')} scope="col">
                  GP
                </th>
                <th className={cx('col-score')} scope="col">
                  {scoringType === 'points' ? 'Fan Pts' : 'Z-score'}
                </th>
              </tr>
            </thead>
            <tbody>
              {lineup.map((row, index) => (
                <tr
                  // The slots are fixed places, and two of them can share a name.
                  key={index}
                  className={cx('lineup-row', changed.has(index) && 'lineup-row--changed')}
                >
                  <td className={cx('col-slot')}>
                    <span className={cx(`slot-chip pos--${row.slot.toLowerCase()}`)}>
                      {row.slot}
                    </span>
                  </td>
                  {row.player ? (
                    <FilledSlot row={row} player={row.player} scoringType={scoringType} />
                  ) : (
                    <EmptySlot loading={isLoading} />
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <p className={cx('lineup-foot')}>
          {
            "Filled from the real player pool, every player's own line. Edit a value above and watch the slots change. "
          }
          <noscript>The slots fill once the page runs; this reader does not run it.</noscript>
        </p>
      </section>
    </app-landing-lineup>
  );
}

/**
 * One weight. A text field rather than a number field, as the editor's weight row: Chromium prints
 * a number field in the machine's locale, and 4.5 came out as 4,5 beside a table that prints 4.5.
 */
function WeightField({
  statKey,
  weight,
  onWeight,
}: {
  readonly statKey: ScoringStatKey;
  readonly weight: number;
  readonly onWeight: (weight: number) => void;
}) {
  const field = useBoundValue<HTMLInputElement>(weight);
  return (
    <label className={cx('weight')}>
      <span className={cx('weight-label')}>{STAT_LABELS[statKey]}</span>
      <input
        ref={field}
        className={cx('weight-input')}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        // What the prerendered page shows before its scripts run; the field is `useBoundValue`'s
        // from then on, and this never changes under it.
        defaultValue={DEFAULT_STAT_WEIGHTS[statKey]}
        onChange={(event) => onWeight(parseDecimalInput(event.target.value))}
      />
    </label>
  );
}

function FilledSlot({
  row,
  player,
  scoringType,
}: {
  readonly row: LineupRow;
  readonly player: Player;
  readonly scoringType: ScoringType;
}) {
  return (
    <>
      <td className={cx('col-player')}>
        <span className={cx('player-name')}>{player.name}</span>
        <span className={cx('player-meta')}>
          <PositionChips positions={player.type === 'skater' ? [...player.positions] : ['G']} />
          {player.teamAbbrev && <span className={cx('player-club')}>{player.teamAbbrev}</span>}
          <span className={cx('player-line')}>{lineOf(player)}</span>
        </span>
      </td>
      <td className={cx('col-num')}>{row.gp}</td>
      <td className={cx('col-score')}>{row.score?.toFixed(scoringType === 'points' ? 1 : 2)}</td>
    </>
  );
}

function EmptySlot({ loading }: { readonly loading: boolean }) {
  return (
    <>
      <td className={cx('col-player')}>
        <span className={cx('pending-bar pending-bar--name')} aria-hidden="true"></span>
        <span className={cx('pending-bar pending-bar--meta')} aria-hidden="true"></span>
        {loading && <span className={cx('sr-only')}>Loading the player pool</span>}
      </td>
      <td className={cx('col-num')}>
        <span className={cx('pending-bar pending-bar--num')} aria-hidden="true"></span>
      </td>
      <td className={cx('col-score')}>
        <span className={cx('pending-bar pending-bar--num')} aria-hidden="true"></span>
      </td>
    </>
  );
}

/**
 * The figures the row's total is made of, in the weights row's order, so a changed weight has a
 * visible cause: set goals to nothing and the 48 Goals beside the name is what stopped counting.
 * A skater's line stops after four: that is what fits beside the name at the card's width, and a
 * fifth figure cut mid-number read as a wrong number rather than a dropped one.
 */
function lineOf(player: Player): string {
  const scoring = player.stats.scoring as Record<string, number | undefined>;
  return LINEUP_WEIGHT_KEYS.slice(0, LINE_FIGURES)
    .flatMap((key) => {
      const value = scoring[key];
      return value === undefined ? [] : [`${Math.round(value)} ${STAT_LABELS[key]}`];
    })
    .join(' · ');
}

/** The slots whose player just changed, held for a moment so the eye can catch the move. */
function useChangedSlots(lineup: readonly LineupRow[]): ReadonlySet<number> {
  const [changed, setChanged] = useState(NO_SLOTS);
  const previous = useRef(EMPTY_LINEUP);
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Before the browser paints, so the slot is drawn highlighted from its first frame.
  useLayoutEffect(() => {
    const moved = changedSlots(previous.current, lineup);
    // The pool's arrival fills every slot at once, and highlighting them all would say nothing:
    // the highlight is for a change the visitor caused to a card already filled.
    const arrival = previous.current.every((row) => row.player === null);
    previous.current = lineup;
    if (moved.length === 0 || arrival) {
      return;
    }
    setChanged(new Set(moved));
    clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => setChanged(NO_SLOTS), HIGHLIGHT_HOLD_MS);
  }, [lineup]);
  useLayoutEffect(() => () => clearTimeout(holdTimer.current), []);

  return changed;
}
