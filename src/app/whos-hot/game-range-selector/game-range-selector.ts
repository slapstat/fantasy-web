import { Component, computed, input, model, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon/icon';
import {
  BEFORE_FIRST_GAME,
  FIRST_GAME,
  FREE_PRESET,
  gamesIn,
  isLastGames,
  lastGamesRange,
  PRESETS,
  RangePreset,
  SeasonSpan,
  seasonSpanRange,
} from './game-range';

export * from './game-range';

type Thumb = 'from' | 'to';

/**
 * Picks the stretch of schedule to measure, in team game numbers.
 *
 * Game numbers rather than dates, because they are the unit the whole feature is expressed in:
 * every team plays its 41st game at a different time, but "games 50-82" is the same closing
 * stretch of the season for all of them.
 *
 * The two bounds share one track: two native range inputs stacked on the same rail, each
 * contributing a handle. Two sliders would let the eye read them as independent settings when
 * they are really one interval, and it costs twice the height for half the meaning.
 *
 * The bounds push each other rather than allowing an impossible range — dragging `from` past
 * `to` takes `to` with it, which is what a user reaching for a later window means.
 *
 * A "Last N" pill is kept as `lastGames` and the rail only shows where it falls, back from
 * `latestGame`. A season pill is kept as `seasonSpan`, by name, and the page draws it against
 * whichever season is shown. Moving either handle turns either kind into the explicit range it
 * was showing.
 */
@Component({
  selector: 'app-game-range-selector',
  imports: [RouterLink, IconComponent],
  templateUrl: './game-range-selector.html',
  styleUrl: './game-range-selector.css',
})
export class GameRangeSelectorComponent {
  /** The selected season's own length: 82 games in 2025-26, 84 in 2026-27. */
  readonly scheduleLength = input.required<number>();

  /** The furthest the season has got, which is where "the last N" is drawn back from. */
  readonly latestGame = input.required<number>();

  /**
   * Whether picking the range is closed to this account. Everything that moves the bounds goes
   * flat: the presets other than the free one, the rail and the two boxes. The free preset stays
   * live so the row still reads as a choice that has been made rather than a dead strip, and the
   * lock beside it says who the rest is for.
   */
  readonly locked = input(false);
  readonly fromGame = model.required<number>();
  readonly toGame = model.required<number>();
  readonly lastGames = model.required<number | null>();
  /** At most one of this and `lastGames` is set; with neither, the range is its two bounds. */
  readonly seasonSpan = model.required<SeasonSpan | null>();
  readonly perGame = model.required<boolean>();
  readonly minGames = model.required<number>();

  readonly presets = PRESETS;
  readonly railStart = BEFORE_FIRST_GAME;
  readonly firstGame = FIRST_GAME;

  /**
   * Which handle the pointer is closest to. Stacked handles overlap when the range is narrow,
   * and hit testing happens before any event reaches us — so the winner has to be decided on
   * hover, while there is still time to raise it above the other one.
   */
  readonly activeThumb = signal<Thumb>('to');

  readonly spanLength = computed(() => gamesIn(this.fromGame(), this.toGame()));

  /**
   * Only the span length. The two bounds sit in the boxes at either end of the rail, so
   * repeating them here would be the same fact twice — the count is the one thing the row
   * cannot be read off directly.
   */
  readonly summary = computed(() => {
    const games = this.spanLength();
    return `${games} game${games === 1 ? '' : 's'}`;
  });

  /** The band between the handles, drawn on the rail behind them. */
  readonly fillStyle = computed(() => ({
    left: this.railOffset(this.positionOf(this.fromGame())),
    right: this.railOffset(1 - this.positionOf(this.toGame())),
  }));

  /** Every preset but the free one, once the range is locked. */
  readonly isPresetLocked = computed(() => {
    const locked = this.locked();
    return (preset: RangePreset) => locked && preset !== FREE_PRESET;
  });

  /**
   * By what is kept, not by the games on the rail. A range dragged by hand onto games 0-82 is not
   * "Full season": it stays games 0-82 in an 84-game season, and a lit pill would say it follows.
   */
  readonly isPresetActive = computed(() => {
    const lastGames = this.lastGames();
    const seasonSpan = this.seasonSpan();
    return (preset: RangePreset) =>
      isLastGames(preset) ? lastGames === preset.lastGames : seasonSpan === preset.seasonSpan;
  });

  applyPreset(preset: RangePreset): void {
    if (isLastGames(preset)) {
      const { from, to } = lastGamesRange(this.latestGame(), preset.lastGames);
      this.lastGames.set(preset.lastGames);
      this.seasonSpan.set(null);
      this.fromGame.set(from);
      this.toGame.set(to);
      return;
    }
    const { from, to } = seasonSpanRange(preset.seasonSpan, this.scheduleLength());
    this.lastGames.set(null);
    this.seasonSpan.set(preset.seasonSpan);
    this.fromGame.set(from);
    this.toGame.set(to);
  }

  /** The start may reach back before the first game; see {@link BEFORE_FIRST_GAME}. */
  onFromInput(event: Event): void {
    const value = this.clamp(event, BEFORE_FIRST_GAME);
    this.lastGames.set(null);
    this.seasonSpan.set(null);
    this.fromGame.set(value);
    if (value > this.toGame()) {
      this.toGame.set(value);
    }
  }

  /** The end may not: a range has to hold at least one game to measure. */
  onToInput(event: Event): void {
    const value = this.clamp(event, FIRST_GAME);
    this.lastGames.set(null);
    this.seasonSpan.set(null);
    this.toGame.set(value);
    if (value < this.fromGame()) {
      this.fromGame.set(value);
    }
  }

  /**
   * Held to the season rather than to the range. The minimum is a setting of its own, not a
   * function of the stretch it happens to be typed against: moving the range must never change
   * the number in this box. The page holds the filter itself to the range it is applied to.
   */
  onMinGamesInput(event: Event): void {
    const raw = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(raw)) {
      this.minGames.set(Math.min(this.scheduleLength(), Math.max(1, Math.round(raw))));
    }
  }

  togglePerGame(): void {
    this.perGame.update((on) => !on);
  }

  /**
   * A press already in progress owns the interaction through pointer capture, so swapping the
   * handles underneath it would only make the one being dragged flicker behind the other.
   */
  onTrackHover(event: PointerEvent): void {
    if (event.buttons !== 0) {
      return;
    }
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (bounds.width === 0) {
      return;
    }
    const pointer = (event.clientX - bounds.left) / bounds.width;
    const toFrom = Math.abs(pointer - this.positionOf(this.fromGame()));
    const toTo = Math.abs(pointer - this.positionOf(this.toGame()));
    this.activeThumb.set(toFrom <= toTo ? 'from' : 'to');
  }

  /** Where a game number sits along the track, 0 before the first game and 1 at the last. */
  private positionOf(game: number): number {
    const span = Math.max(1, this.scheduleLength() - BEFORE_FIRST_GAME);
    return Math.min(1, Math.max(0, (game - BEFORE_FIRST_GAME) / span));
  }

  /**
   * A handle's centre never reaches the very end of the track — it stops half a handle short at
   * either end. The band has to follow the same inset, or it drifts out from under the handles
   * as they approach the edges.
   */
  private railOffset(fraction: number): string {
    return `calc(${(fraction * 100).toFixed(3)}% + ${(0.5 - fraction).toFixed(4)} * var(--thumb-size))`;
  }

  private clamp(event: Event, lowest: number): number {
    const raw = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(raw)) {
      return this.fromGame();
    }
    return Math.min(this.scheduleLength(), Math.max(lowest, Math.round(raw)));
  }
}
