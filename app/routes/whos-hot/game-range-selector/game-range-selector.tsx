import { type InputEvent, type PointerEvent, useState } from 'react';
import {
  BEFORE_FIRST_GAME,
  FIRST_GAME,
  FREE_PRESET,
  gamesIn,
  isLastGames,
  lastGamesRange,
  PRESETS,
  type RangePreset,
  type SeasonSpan,
  seasonSpanRange,
} from '../../../../src/app/whos-hot/game-range-selector/game-range';
import { useBoundValue } from '../../../shared/bound-value';
import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { AppLink } from '../../../shared/link/app-link';
import styles from './game-range-selector.module.css';

const cx = moduleClasses(styles);

type Thumb = 'from' | 'to';

export interface GameRangeSelectorProps {
  /** The selected season's own length: 82 games in 2025-26, 84 in 2026-27. */
  readonly scheduleLength: number;
  /** The furthest the season has got, which is where "the last N" is drawn back from. */
  readonly latestGame: number;
  /**
   * Whether picking the range is closed to this account. Everything that moves the bounds goes
   * flat: the presets other than the free one, the rail and the two boxes. The free preset stays
   * live so the row still reads as a choice that has been made rather than a dead strip, and the
   * lock beside it says who the rest is for.
   */
  readonly locked?: boolean;
  readonly fromGame: number;
  readonly onFromGameChange: (game: number) => void;
  readonly toGame: number;
  readonly onToGameChange: (game: number) => void;
  readonly lastGames: number | null;
  readonly onLastGamesChange: (count: number | null) => void;
  /** At most one of this and `lastGames` is set; with neither, the range is its two bounds. */
  readonly seasonSpan: SeasonSpan | null;
  readonly onSeasonSpanChange: (span: SeasonSpan | null) => void;
  readonly perGame: boolean;
  readonly onPerGameChange: (on: boolean) => void;
  readonly minGames: number;
  readonly onMinGamesChange: (games: number) => void;
}

/**
 * Picks the stretch of schedule to measure, in team game numbers: Angular's
 * `<app-game-range-selector>`, whose comment says why game numbers rather than dates, and why the
 * two bounds share one track. Each of Angular's two-way bindings is a value and its `onXChange`,
 * called in the order Angular's component sets its models.
 */
export function GameRangeSelector({
  scheduleLength,
  latestGame,
  locked = false,
  fromGame,
  onFromGameChange,
  toGame,
  onToGameChange,
  lastGames,
  onLastGamesChange,
  seasonSpan,
  onSeasonSpanChange,
  perGame,
  onPerGameChange,
  minGames,
  onMinGamesChange,
}: GameRangeSelectorProps) {
  /**
   * Which handle the pointer is closest to. Stacked handles overlap when the range is narrow,
   * and hit testing happens before any event reaches us — so the winner has to be decided on
   * hover, while there is still time to raise it above the other one.
   */
  const [activeThumb, setActiveThumb] = useState<Thumb>('to');

  const fromBox = useBoundValue<HTMLInputElement>(fromGame);
  const fromThumb = useBoundValue<HTMLInputElement>(fromGame);
  const toThumb = useBoundValue<HTMLInputElement>(toGame);
  const toBox = useBoundValue<HTMLInputElement>(toGame);

  const spanLength = gamesIn(fromGame, toGame);

  /**
   * Only the span length. The two bounds sit in the boxes at either end of the rail, so
   * repeating them here would be the same fact twice — the count is the one thing the row
   * cannot be read off directly.
   */
  const summary = `${spanLength} game${spanLength === 1 ? '' : 's'}`;

  /** Where a game number sits along the track, 0 before the first game and 1 at the last. */
  const positionOf = (game: number): number => {
    const span = Math.max(1, scheduleLength - BEFORE_FIRST_GAME);
    return Math.min(1, Math.max(0, (game - BEFORE_FIRST_GAME) / span));
  };

  /** The band between the handles, drawn on the rail behind them. */
  const fillStyle = {
    left: railOffset(positionOf(fromGame)),
    right: railOffset(1 - positionOf(toGame)),
  };

  /** Every preset but the free one, once the range is locked. */
  const isPresetLocked = (preset: RangePreset) => locked && preset !== FREE_PRESET;

  /**
   * By what is kept, not by the games on the rail. A range dragged by hand onto games 0-82 is not
   * "Full season": it stays games 0-82 in an 84-game season, and a lit pill would say it follows.
   */
  const isPresetActive = (preset: RangePreset) =>
    isLastGames(preset) ? lastGames === preset.lastGames : seasonSpan === preset.seasonSpan;

  const applyPreset = (preset: RangePreset): void => {
    if (isLastGames(preset)) {
      const { from, to } = lastGamesRange(latestGame, preset.lastGames);
      onLastGamesChange(preset.lastGames);
      onSeasonSpanChange(null);
      onFromGameChange(from);
      onToGameChange(to);
      return;
    }
    const { from, to } = seasonSpanRange(preset.seasonSpan, scheduleLength);
    onLastGamesChange(null);
    onSeasonSpanChange(preset.seasonSpan);
    onFromGameChange(from);
    onToGameChange(to);
  };

  const clamp = (event: InputEvent<HTMLInputElement>, lowest: number): number => {
    const raw = Number(event.currentTarget.value);
    if (!Number.isFinite(raw)) {
      return fromGame;
    }
    return Math.min(scheduleLength, Math.max(lowest, Math.round(raw)));
  };

  /** The start may reach back before the first game; see `BEFORE_FIRST_GAME`. */
  const onFromInput = (event: InputEvent<HTMLInputElement>): void => {
    const value = clamp(event, BEFORE_FIRST_GAME);
    onLastGamesChange(null);
    onSeasonSpanChange(null);
    onFromGameChange(value);
    if (value > toGame) {
      onToGameChange(value);
    }
  };

  /** The end may not: a range has to hold at least one game to measure. */
  const onToInput = (event: InputEvent<HTMLInputElement>): void => {
    const value = clamp(event, FIRST_GAME);
    onLastGamesChange(null);
    onSeasonSpanChange(null);
    onToGameChange(value);
    if (value < fromGame) {
      onFromGameChange(value);
    }
  };

  /**
   * A press already in progress owns the interaction through pointer capture, so swapping the
   * handles underneath it would only make the one being dragged flicker behind the other.
   */
  const onTrackHover = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.buttons !== 0) {
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width === 0) {
      return;
    }
    const pointer = (event.clientX - bounds.left) / bounds.width;
    const toFrom = Math.abs(pointer - positionOf(fromGame));
    const toTo = Math.abs(pointer - positionOf(toGame));
    setActiveThumb(toFrom <= toTo ? 'from' : 'to');
  };

  return (
    <app-game-range-selector>
      {/* Which games, and how to count them. Which season is not asked here: it frames the whole
          page rather than this row, so it is asked once, up beside the page title. */}
      <section className={cx('range-bar')} aria-label="Game range and scoring options">
        {/* The pills and the rail are one question asked twice over — by name, then exactly —
            so they are one group under one label rather than two rows that happen to sit
            together. */}
        <div className={cx('range-group')} role="group" aria-labelledby="whos-hot-range-label">
          <div className={cx('range-field')}>
            <span className={cx('field-label')} id="whos-hot-range-label">
              Game range
            </span>
            <div className={cx('presets')}>
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={cx('preset', isPresetActive(preset) && 'preset--active')}
                  aria-pressed={isPresetActive(preset)}
                  disabled={isPresetLocked(preset)}
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}

              {/* Sits at the end of the row it explains, so the flat pills beside it are never a
                  mystery: they are off because of this, and this is the way to turn them on. */}
              {locked && (
                <AppLink className="premium-lock premium-badge" to="/premium">
                  <Icon name="lock" size="0.85em" />
                  Premium
                </AppLink>
              )}
            </div>
          </div>

          <div className={cx('range-slider')}>
            <input
              ref={fromBox}
              className={cx('game-number')}
              type="number"
              min={BEFORE_FIRST_GAME}
              max={scheduleLength}
              step="1"
              aria-label="First game in the range"
              disabled={locked}
              onInput={onFromInput}
            />
            {/* Both handles share one scale, so both run from before the first game; the end
                handle is held at game 1 or later by its handler, since a range has to hold a
                game. */}
            <div className={cx('track', locked && 'track--locked')} onPointerMove={onTrackHover}>
              <div className={cx('track-rail')} aria-hidden="true"></div>
              <div className={cx('track-fill')} aria-hidden="true" style={fillStyle}></div>
              <input
                ref={fromThumb}
                className={cx('thumb', activeThumb === 'from' && 'thumb--on-top')}
                type="range"
                min={BEFORE_FIRST_GAME}
                max={scheduleLength}
                step="1"
                aria-label="Drag to set the first game in the range"
                aria-valuetext={
                  fromGame === BEFORE_FIRST_GAME ? 'Before the first game' : 'Game ' + fromGame
                }
                disabled={locked}
                onInput={onFromInput}
              />
              <input
                ref={toThumb}
                className={cx('thumb', activeThumb === 'to' && 'thumb--on-top')}
                type="range"
                min={BEFORE_FIRST_GAME}
                max={scheduleLength}
                step="1"
                aria-label="Drag to set the last game in the range"
                aria-valuetext={'Game ' + toGame}
                disabled={locked}
                onInput={onToInput}
              />
            </div>
            <input
              ref={toBox}
              className={cx('game-number')}
              type="number"
              min={FIRST_GAME}
              max={scheduleLength}
              step="1"
              aria-label="Last game in the range"
              disabled={locked}
              onInput={onToInput}
            />
            <span className={cx('range-summary')}>{summary}</span>
          </div>
        </div>

        <div className={cx('range-options')}>
          <div className={cx('option')}>
            <button
              type="button"
              className={cx('switch')}
              role="switch"
              aria-checked={perGame}
              onClick={() => onPerGameChange(!perGame)}
            >
              <span className={cx('switch-track')} aria-hidden="true">
                <span className={cx('switch-knob')}></span>
              </span>
              Per game
            </button>
          </div>

          {/* The minimum only means something once the leaderboard is scored per game: a rate
              off two games is the thing it guards against, while in totals mode a player who
              barely played already shows small totals and sorts himself to the bottom. Shown
              next to the switch that gives it a job, and not applied while that switch is off,
              so the number on screen is always a filter that is actually running. */}
          {perGame && (
            <MinGamesOption
              scheduleLength={scheduleLength}
              minGames={minGames}
              onMinGamesChange={onMinGamesChange}
            />
          )}
        </div>
      </section>
    </app-game-range-selector>
  );
}

interface MinGamesOptionProps {
  readonly scheduleLength: number;
  readonly minGames: number;
  readonly onMinGamesChange: (games: number) => void;
}

/**
 * The Min. games box, a component of its own so its value is written when it is drawn, as
 * Angular's `@if` draws it afresh with its binding, and not only when `minGames` next changes.
 */
function MinGamesOption({ scheduleLength, minGames, onMinGamesChange }: MinGamesOptionProps) {
  const box = useBoundValue<HTMLInputElement>(minGames);

  /**
   * Held to the season rather than to the range. The minimum is a setting of its own, not a
   * function of the stretch it happens to be typed against: moving the range must never change
   * the number in this box. The page holds the filter itself to the range it is applied to.
   */
  const onMinGamesInput = (event: InputEvent<HTMLInputElement>): void => {
    const raw = Number(event.currentTarget.value);
    if (Number.isFinite(raw)) {
      onMinGamesChange(Math.min(scheduleLength, Math.max(1, Math.round(raw))));
    }
  };

  return (
    <div className={cx('option min-games')}>
      <label htmlFor="min-games">Min. games</label>
      <input
        ref={box}
        id="min-games"
        type="number"
        min="1"
        max={scheduleLength}
        step="1"
        onInput={onMinGamesInput}
      />
    </div>
  );
}

/**
 * A handle's centre never reaches the very end of the track — it stops half a handle short at
 * either end. The band has to follow the same inset, or it drifts out from under the handles
 * as they approach the edges.
 */
function railOffset(fraction: number): string {
  return `calc(${(fraction * 100).toFixed(3)}% + ${(0.5 - fraction).toFixed(4)} * var(--thumb-size))`;
}
