import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
  FULL_SEASON_GAMES,
} from '../../../src/app/draft-projection/projection-defaults';
import type { ScoringType } from '../../../src/app/models/projection.model';
import {
  settleWholeField,
  typedWhole,
  type WholeRange,
} from '../../../src/app/shared/whole-number-field';
import { useBoundValue } from '../bound-value';
import { moduleClasses } from '../class-names';
import { HelpTip } from '../help-tip/help-tip';
import { Icon } from '../icon/icon';
import { useLinkedState } from '../linked-state';
import { RosterSlotsEditor } from '../roster-slots-editor/roster-slots-editor';
import styles from './league-settings-menu.module.css';

const cx = moduleClasses(styles);

const LEAGUE_SIZE: WholeRange = { min: 2, max: 30 };
const GOALIE_GAMES: WholeRange = { min: 0, max: FULL_SEASON_GAMES };

export interface LeagueSettingsMenuProps {
  readonly scoringType: ScoringType;
  /** Set once a league has been imported — these settings then have a provenance worth stating. */
  readonly syncedLeagueName?: string | null;
  readonly onManageSync?: () => void;
  /**
   * Whether the menu sets the league's size and roster. Off in the draft setup, which asks for
   * both itself — the size as the teams it seats — and must not ask twice.
   */
  readonly sizing?: boolean;
  readonly leagueSize?: number;
  readonly onLeagueSizeChange?: (leagueSize: number) => void;
  readonly rosterSlots?: RosterSlots;
  readonly onRosterSlotsChange?: (rosterSlots: RosterSlots) => void;
  readonly minGoalieGames?: number;
  readonly onMinGoalieGamesChange?: (minGoalieGames: number) => void;
}

/**
 * Facts about the league itself — how big it is, what it rosters, and where those answers were
 * imported from: Angular's `<app-league-settings-menu>`, whose comment says why a points league's
 * weights are not here, and why an imported league holds its size and roster while the goalie
 * minimum stays the user's.
 *
 * Each of Angular's three `model`s is a value and its `onXChange`: the caller's value, or
 * Angular's default where none is given, until the menu sets its own and says so — only when it
 * changes, as a `model` says only then.
 */
export function LeagueSettingsMenu({
  scoringType,
  syncedLeagueName = null,
  onManageSync,
  sizing = true,
  leagueSize: leagueSizeInput = DEFAULT_LEAGUE_SIZE,
  onLeagueSizeChange,
  rosterSlots: rosterSlotsInput = DEFAULT_ROSTER_SLOTS,
  onRosterSlotsChange,
  minGoalieGames: minGoalieGamesInput = DEFAULT_MIN_GOALIE_GAMES,
  onMinGoalieGamesChange,
}: LeagueSettingsMenuProps) {
  const [leagueSize, setOwnLeagueSize] = useLinkedState([leagueSizeInput], () => leagueSizeInput);
  const [rosterSlots, setOwnRosterSlots] = useLinkedState(
    [rosterSlotsInput],
    () => rosterSlotsInput,
  );
  const [minGoalieGames, setOwnMinGoalieGames] = useLinkedState(
    [minGoalieGamesInput],
    () => minGoalieGamesInput,
  );
  const locked = syncedLeagueName !== null;

  function setLeagueSize(next: number): void {
    if (!Object.is(next, leagueSize)) {
      setOwnLeagueSize(next);
      onLeagueSizeChange?.(next);
    }
  }

  function setRosterSlots(next: RosterSlots): void {
    if (!Object.is(next, rosterSlots)) {
      setOwnRosterSlots(next);
      onRosterSlotsChange?.(next);
    }
  }

  function setMinGoalieGames(next: number): void {
    if (!Object.is(next, minGoalieGames)) {
      setOwnMinGoalieGames(next);
      onMinGoalieGamesChange?.(next);
    }
  }

  /** A size as it is typed: set once it is one the box can keep, held to the range when left. */
  function onLeagueSizeInput(value: string): void {
    if (locked) {
      return;
    }
    const size = typedWhole(value, LEAGUE_SIZE);
    if (size !== null) {
      setLeagueSize(size);
    }
  }

  /** The size box left, by a blur or by the Enter that closes the menu. */
  function onLeagueSizeLeave(field: HTMLInputElement): void {
    if (locked) {
      return;
    }
    const size = settleWholeField(field, LEAGUE_SIZE, leagueSize);
    if (size !== null) {
      setLeagueSize(size);
    }
  }

  function onMinGoalieGamesInput(value: string): void {
    const games = typedWhole(value, GOALIE_GAMES);
    if (games !== null) {
      setMinGoalieGames(games);
    }
  }

  function onMinGoalieGamesLeave(field: HTMLInputElement): void {
    const games = settleWholeField(field, GOALIE_GAMES, minGoalieGames);
    if (games !== null) {
      setMinGoalieGames(games);
    }
  }

  return (
    <app-league-settings-menu className={styles['host']}>
      <p className={cx('menu-title')}>League setup</p>

      {syncedLeagueName ? (
        <>
          <div className={cx('sync-provenance')}>
            <span className={cx('sync-dot')} aria-hidden="true"></span>
            <span className={cx('sync-league')}>Imported from {syncedLeagueName}</span>
          </div>
          <button type="button" className={cx('menu-item')} onClick={() => onManageSync?.()}>
            <Icon name="refresh" />
            Re-sync, change or disconnect
          </button>
          <div className={cx('menu-separator')}></div>
        </>
      ) : null}

      {scoringType === 'category' ? (
        <>
          {sizing ? (
            <div className={cx('menu-field')}>
              <label htmlFor="league-size-input">League size</label>
              <span className={cx('field-with-unit')}>
                <NumberField
                  id="league-size-input"
                  min="2"
                  max="30"
                  value={leagueSize}
                  disabled={locked}
                  onInput={onLeagueSizeInput}
                  onLeave={onLeagueSizeLeave}
                />
                <span className={cx('field-unit')}>teams</span>
              </span>
            </div>
          ) : null}

          <div className={cx('menu-field')}>
            <span className={cx('field-label')}>
              <label htmlFor="min-goalie-games-input">Minimum goalie games</label>
              <HelpTip
                label="What the goalie minimum does"
                text="Goalies projected below this minimum are ranked last."
              />
            </span>
            <NumberField
              id="min-goalie-games-input"
              min="0"
              max={FULL_SEASON_GAMES}
              value={minGoalieGames}
              onInput={onMinGoalieGamesInput}
              onLeave={onMinGoalieGamesLeave}
            />
          </div>

          {sizing ? (
            <>
              <div className={cx('menu-separator')}></div>
              <p className={cx('menu-title')}>Roster slots</p>
              <RosterSlotsEditor
                rosterSlots={rosterSlots}
                onRosterSlotsChange={setRosterSlots}
                disabled={locked}
              />
              {locked ? (
                <p className={cx('menu-note')}>
                  Set by {syncedLeagueName}. Disconnect the league to change them.
                </p>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </app-league-settings-menu>
  );
}

/**
 * A number box, as Angular's `[value]` binding writes it: only when the value changes. Left by a
 * blur or by the Enter that closes the menu, as Angular's `(blur)` and `(keydown.enter)`.
 */
function NumberField({
  id,
  min,
  max,
  value,
  disabled,
  onInput,
  onLeave,
}: {
  readonly id: string;
  readonly min: string;
  readonly max: string | number;
  readonly value: number;
  readonly disabled?: boolean;
  readonly onInput: (value: string) => void;
  readonly onLeave: (field: HTMLInputElement) => void;
}) {
  const field = useBoundValue<HTMLInputElement>(value);
  return (
    <input
      ref={field}
      id={id}
      type="number"
      min={min}
      max={max}
      disabled={disabled}
      onInput={(event) => onInput(event.currentTarget.value)}
      onBlur={(event) => onLeave(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          onLeave(event.currentTarget);
        }
      }}
    />
  );
}
