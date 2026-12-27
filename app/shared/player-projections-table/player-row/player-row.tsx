import { type FocusEvent, memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { PlayerInjury } from '../../../../src/app/api/models/player-injury';
import type { DecimalStatKey } from '../../../../src/app/draft-projection/projection-settings-section/model';
import type { Player } from '../../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../../src/app/models/position.model';
import type {
  ActiveColumns,
  PlayerScore,
  Projection,
  ScoringType,
} from '../../../../src/app/models/projection.model';
import type { StatKey } from '../../../../src/app/models/stat-key.model';
import { decimalNumber } from '../../../../src/app/pipes/decimal-number';
import { StatInfo } from '../../../../src/app/services/stat-info';
import { StatWarningRules } from '../../../../src/app/services/stat-warning';
import type { TierBadge } from '../../../../src/app/services/tier';
import { useBoundValue } from '../../bound-value';
import { moduleClasses } from '../../class-names';
import { PlayerHeadshot } from '../../player-headshot/player-headshot';
import { Popover } from '../../popover/popover';
import { PositionChips } from '../../position-chips/position-chips';
import { Tooltip } from '../../tooltip/tooltip';
import { PositionMenu } from '../position-menu/position-menu';
import styles from './player-row.module.css';
import { StatInput, type StatInputEvent, type ToiKeydownEvent } from './stat-input';

const cx = moduleClasses(styles);

const statInfo = new StatInfo();
const statWarnings = new StatWarningRules();

/** A goalie's positions to correct: none, since he is always and only G. */
const NO_SKATER_POSITIONS: ReadonlySet<SkaterPosition> = new Set();

/** Angular's `formatDate(…, 'd MMMM', 'en')`: "7 November". */
const DAY_AND_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

/** The positions the owner set for one player, or null to go back to the default ones. */
export interface PositionsChange {
  readonly playerId: number;
  readonly positions: SkaterPosition[] | null;
}

/** A place typed into the # column. */
export interface RankChange {
  readonly playerId: number;
  readonly rank: number;
}

export interface PlayerRowProps {
  readonly positionRank: number;
  readonly totalRank: number | null;
  /** Whether the place in this column is one the owner sets, rather than one that was computed. */
  readonly rankEditable?: boolean;
  readonly projection: Projection;
  readonly playerScore: PlayerScore;
  readonly scoringType: ScoringType;
  readonly activeColumns: ActiveColumns;
  readonly player: Player;
  /**
   * The name as a phone shows it ("C. McDavid"), or null to show it whole. Worked out by the
   * table, since whether a short form is safe depends on every other name in it.
   */
  readonly shortName?: string | null;
  /**
   * Whether the table draws a headshot beside each name — decided over the whole table
   * (`hasHeadshots`), not per row, so a player without a picture still lines up with those who
   * have one. Required so no table can forget to decide.
   */
  readonly showHeadshot: boolean;
  /** Whether this player is a rookie this season. False also covers "we could not find out". */
  readonly rookie?: boolean;
  /** The current injury report for this player, or null when he is not on it. */
  readonly injury?: PlayerInjury | null;
  readonly decimalSettings: Record<DecimalStatKey, number>;
  readonly isEditing?: boolean;
  readonly belowMinGames?: boolean;
  /** The tier chip to show beside the positions, or null when tiers are off or he has none. */
  readonly tierBadge?: TierBadge | null;
  readonly readonly?: boolean;
  /**
   * Whether the owner may overrule this player's positions. Off wherever the board is somebody
   * else's or nothing is saved: a shared projection, the landing demo.
   */
  readonly positionsEditable?: boolean;
  /** Whether the positions shown are the owner's correction rather than the default ones. */
  readonly positionsOverridden?: boolean;
  /** How many players are corrected in all, so the menu can offer to put them all back. */
  readonly positionsOverriddenCount?: number;
  /** The row's place in the whole table (`aria-rowindex`), where the table draws only a part. */
  readonly ariaRowIndex?: number;
  readonly onStatInput?: (change: StatInputEvent) => void;
  readonly onPositionsChanged?: (change: PositionsChange) => void;
  readonly onPositionsReset?: () => void;
  readonly onToiKeydown?: (keydown: ToiKeydownEvent) => void;
  readonly onRankChanged?: (change: RankChange) => void;
  /**
   * Focus came into the row from outside it: the table's `(focusin)` on Angular's host, given the
   * row's player.
   */
  readonly onFocusIn?: (playerId: number) => void;
  /**
   * Focus left an element of the row: the table's `(focusout)` on Angular's host. The event's
   * `currentTarget` is the `<tr>` and its `relatedTarget` where the focus went.
   */
  readonly onFocusOut?: (event: FocusEvent<HTMLTableRowElement>) => void;
}

/**
 * One player's row of the projections table: Angular's `<tr app-player-row>`. It is the `<tr>`
 * itself, so it renders the `<tr>` with the host's attribute and classes; give it inside the
 * table's `<tbody>`. Drawn 250 at a time and again on every edit, so it is memoised: give it
 * stable callbacks, and objects whose identity holds while their value does.
 *
 * The focus handlers are the browser's `focusin` and `focusout` on the row, as Angular's host
 * listeners hear them: React's `onFocus` and `onBlur` bubble through a portal too, so the
 * position menu's panel (drawn at the end of the page, as CDK's overlay is) would count as the
 * row, and they are handed on only for an element inside the `<tr>`.
 */
export const PlayerRow = memo(function PlayerRow({
  positionRank,
  totalRank,
  rankEditable = false,
  projection,
  playerScore,
  scoringType,
  activeColumns,
  player,
  shortName = null,
  showHeadshot,
  rookie = false,
  injury = null,
  decimalSettings,
  isEditing = false,
  belowMinGames = false,
  tierBadge = null,
  readonly = false,
  positionsEditable = false,
  positionsOverridden = false,
  positionsOverriddenCount = 0,
  ariaRowIndex,
  onStatInput,
  onPositionsChanged,
  onPositionsReset,
  onToiKeydown,
  onRankChanged,
  onFocusIn,
  onFocusOut,
}: PlayerRowProps) {
  const rank = totalRank === null ? positionRank.toString() : `${positionRank} (${totalRank})`;

  const { injuryLabel, injuryTooltip } = useMemo(
    () => ({ injuryLabel: injuryLabelOf(injury), injuryTooltip: injuryTooltipOf(injury) }),
    [injury],
  );

  const warnings = useMemo(
    () => statWarnings.warningsFor(projection, activeColumns),
    [projection, activeColumns],
  );

  /** The positions drawn as chips, in the order the pool lists them. */
  const positionList = useMemo<readonly string[]>(
    () => (player.type === 'skater' ? [...player.positions] : ['G']),
    [player],
  );
  /** The same positions in words, for the trigger's accessible name. */
  const playerPosition = positionList.join(', ');
  /** Goalies are always and only G, so there is nothing to correct and no menu to offer. */
  const canEditPositions = positionsEditable && player.type === 'skater';
  const skaterPositions = player.type === 'skater' ? player.positions : NO_SKATER_POSITIONS;

  /** Merged once per row rather than once per cell: the row asks for a dozen-odd stats and each
   * ask used to rebuild the player's whole stat line to read one number out of it. */
  const stats = useMemo(
    () => ({ ...projection.stats.utility, ...projection.stats.scoring }) as Record<StatKey, number>,
    [projection],
  );

  const summary = shownSummary(scoringType, playerScore);
  const summaryText = useMemo(() => decimalNumber(summary, '1.0-2'), [summary]);

  /**
   * A place typed into the # column. Anything that is not a whole place above zero is put back to
   * the one the row has, rather than moving the player somewhere nobody asked for.
   */
  const changeRank = (field: HTMLInputElement) => {
    const typed = Math.trunc(Number(field.value));
    if (!Number.isFinite(typed) || typed < 1) {
      field.value = positionRank.toString();
      return;
    }
    onRankChanged?.({ playerId: projection.playerId, rank: typed });
  };

  const statCell = (col: StatKey, toiKeys: boolean) => (
    <StatInput
      isStatApplicable={statInfo.isStatApplicable(col, player)}
      playerId={projection.playerId}
      statKey={col}
      value={stats[col]}
      decimalSettings={decimalSettings}
      warning={warnings.get(col) ?? null}
      readonly={readonly}
      onStatInput={onStatInput}
      onToiKeydown={toiKeys ? onToiKeydown : undefined}
    />
  );

  return (
    <tr
      app-player-row=""
      aria-rowindex={ariaRowIndex}
      className={cx(styles['host'], isEditing && 'editing-row')}
      onFocus={(event) => {
        if (withinRow(event)) {
          onFocusIn?.(projection.playerId);
        }
      }}
      onBlur={(event) => {
        if (withinRow(event)) {
          onFocusOut?.(event);
        }
      }}
    >
      <td className={cx('col-rank')}>
        {rankEditable ? (
          <RankInput positionRank={positionRank} playerName={player.name} onCommit={changeRank} />
        ) : (
          rank
        )}
      </td>
      <td className={cx('col-name player-name')}>
        <div className={cx('player-name-content')}>
          {showHeadshot ? (
            <PlayerHeadshot
              className={cx('player-headshot')}
              src={player.headshot}
              name={player.name}
            />
          ) : null}
          {/* The name and what is said about the player. Side by side on a wide screen; on a
              phone the group drops under the name (styles.css), so the name keeps the column's
              full width and the positions never compete with it. */}
          <div className={cx('player-identity')}>
            {/* On a phone a short form ("C. McDavid") stands in for the name, from styles.css;
                the full name stays in the markup for a screen reader and for the desktop
                layout. */}
            <span className={cx('player-name-text', shortName && 'player-name-text--short')}>
              <span className={cx('player-name-full')}>{player.name}</span>
              {shortName ? (
                <span className={cx('player-name-short')} aria-hidden="true">
                  {shortName}
                </span>
              ) : null}
            </span>
            <div className={cx('player-meta')}>
              {canEditPositions ? (
                <Popover
                  align="start"
                  trigger={
                    <Tooltip
                      text={
                        positionsOverridden
                          ? 'You set these positions. Click to change them.'
                          : 'Click to set the positions your league uses'
                      }
                    >
                      <button
                        type="button"
                        className={cx(
                          'player-positions',
                          positionsOverridden && 'player-positions--overridden',
                        )}
                        aria-label={'Positions for ' + player.name + ', ' + playerPosition}
                      >
                        <PositionChips positions={positionList} />
                      </button>
                    </Tooltip>
                  }
                >
                  <PositionMenu
                    playerName={player.name}
                    positions={skaterPositions}
                    overridden={positionsOverridden}
                    overriddenCount={positionsOverriddenCount}
                    onPositionsChanged={(positions) =>
                      onPositionsChanged?.({ playerId: player.id, positions })
                    }
                    onAllReset={() => onPositionsReset?.()}
                  />
                </Popover>
              ) : (
                <PositionChips className={cx('player-positions-static')} positions={positionList} />
              )}
              {tierBadge ? (
                <Tooltip text={tierBadge.tooltip}>
                  <span className={cx('tier-chip')}>{tierBadge.label}</span>
                </Tooltip>
              ) : null}
              {rookie ? (
                <Tooltip text="Rookie this season">
                  <span className={cx('rookie-badge')}>R</span>
                </Tooltip>
              ) : null}
              {injury ? (
                <Tooltip text={injuryTooltip}>
                  <span className={cx('injury-badge')}>{injuryLabel}</span>
                </Tooltip>
              ) : null}
              {player.teamAbbrev ? (
                <span className={cx('player-team')}>{player.teamAbbrev}</span>
              ) : null}
              {belowMinGames ? (
                <Tooltip text="Projected below the league minimum in games played.">
                  <span className={cx('below-min-games')}>Below league minimum</span>
                </Tooltip>
              ) : null}
            </div>
          </div>
        </div>
      </td>
      {Array.from(activeColumns.utility, (col) => (
        <td key={col} className={cx(`col-${col}`)}>
          {statCell(col, true)}
        </td>
      ))}
      {Array.from(activeColumns.scoring, (col) => (
        <td key={col}>{statCell(col, false)}</td>
      ))}
      <td className={cx('fan-pts-col fan-pts-cell')}>{summaryText}</td>
    </tr>
  );
}, samePlayerRow);

/**
 * Whether a row draws as it did: every prop the same, the score and the tier chip by what the row
 * shows of them. The table works both out afresh for every row on every edit
 * (`ProjectionsTableRows`), so compared as objects, a stat typed into one row drew all 250 again,
 * each with a tooltip per cell, where Angular's check updates the one figure that moved.
 */
function samePlayerRow(before: PlayerRowProps, after: PlayerRowProps): boolean {
  const keys = Object.keys(after) as (keyof PlayerRowProps)[];
  if (Object.keys(before).length !== keys.length) {
    return false;
  }
  return keys.every((key) => {
    if (!Object.hasOwn(before, key)) {
      return false;
    }
    switch (key) {
      case 'playerScore':
        return (
          shownSummary(before.scoringType, before.playerScore) ===
          shownSummary(after.scoringType, after.playerScore)
        );
      case 'tierBadge':
        return (
          before.tierBadge?.label === after.tierBadge?.label &&
          before.tierBadge?.tooltip === after.tierBadge?.tooltip
        );
      default:
        return Object.is(before[key], after[key]);
    }
  });
}

/** The one figure of the score the row draws: the z-score in a category league, else the points. */
function shownSummary(scoringType: ScoringType, score: PlayerScore): number {
  return scoringType === 'category' ? score.zScore : score.fantasyPoints;
}

/** Whether a focus event's element is inside the row itself, as a native `focusin` on it says. */
function withinRow(event: FocusEvent<HTMLTableRowElement>): boolean {
  return event.currentTarget.contains(event.target);
}

/**
 * The badge text: short enough to sit beside a name without pushing the numbers along. The
 * report's own words are longer than the space, so they are abbreviated to the forms a fantasy
 * manager already reads on a roster page.
 */
function injuryLabelOf(injury: PlayerInjury | null): string {
  const status = injury?.status;
  if (!status) {
    return '';
  }
  if (status === 'Day-To-Day') {
    return 'DTD';
  }
  if (status === 'Suspension') {
    return 'SUSP';
  }
  return status === 'Injured Reserve' ? 'IR' : 'OUT';
}

/** The whole of what the report says, for the reader who stops on the badge. */
function injuryTooltipOf(injury: PlayerInjury | null): string {
  if (!injury) {
    return '';
  }
  const parts = [injury.status];
  if (injury.bodyPart) {
    parts.push(injury.bodyPart.toLowerCase());
  }
  if (injury.expectedReturn) {
    parts.push(`expected back ${DAY_AND_MONTH.format(dateOf(injury.expectedReturn))}`);
  }
  return parts.join(', ');
}

/**
 * A date as Angular's `formatDate` reads a string (`toDate` in `@angular/common`): a date alone
 * (`2026-11-07`, or a year and month) is that day where the reader is, not midnight UTC, which
 * `new Date` would make of it and which west of Greenwich is the day before. The BFF sends a date
 * alone (`format: date`); anything else is left to `new Date`.
 */
function dateOf(value: string): Date {
  const text = value.trim();
  if (/^(\d{4}(-\d{1,2}(-\d{1,2})?)?)$/.test(text)) {
    const [year, month = 1, day = 1] = text.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date(text);
}

/**
 * The # column as a field, while the owner sets the order: Angular's `[value]` binding
 * (`useBoundValue`), and its `(change)`, which is the committed change (Enter, or leaving the
 * field), not React's `onChange`, which is every keystroke.
 */
function RankInput({
  positionRank,
  playerName,
  onCommit,
}: {
  readonly positionRank: number;
  readonly playerName: string;
  readonly onCommit: (field: HTMLInputElement) => void;
}) {
  const field = useBoundValue<HTMLInputElement>(positionRank);
  const commit = useRef(onCommit);
  useLayoutEffect(() => {
    commit.current = onCommit;
  });
  useEffect(() => {
    const input = field.current;
    if (!input) {
      return undefined;
    }
    const onChange = () => commit.current(input);
    input.addEventListener('change', onChange);
    return () => input.removeEventListener('change', onChange);
  }, [field]);
  return (
    <input
      ref={field}
      className={cx('rank-input')}
      type="number"
      min="1"
      step="1"
      inputMode="numeric"
      aria-label={'Rank for ' + playerName}
    />
  );
}
