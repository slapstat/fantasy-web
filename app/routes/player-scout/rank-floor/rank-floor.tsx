import { type InputEvent, type ReactNode, useRef } from 'react';
import { RANK_FLOOR_STEPS } from '../../../../src/app/player-scout/rank-floor/rank-floor-steps';
import { useBoundValue } from '../../../shared/bound-value';
import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { usePlannerLayout } from '../../../shared/planner-layout';
import { Popover, type PopoverHandle } from '../../../shared/popover/popover';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import styles from './rank-floor.module.css';

const cx = moduleClasses(styles);

export interface RankFloorProps {
  /** The deepest place still shown, or null while the whole list is. */
  readonly floor: number | null;
  /**
   * How many players a league this size rosters: its teams times the slots each fills. Null
   * while the league's settings have not landed, and the menu offers the ladder alone.
   */
  readonly depth?: number | null;
  /** How many players are ranked at all: a floor at or past it cuts nobody. */
  readonly ranked?: number;
  /** A depth pressed, or typed: the list held to it. */
  readonly onPicked?: (depth: number) => void;
  /** The cross: the whole list again. */
  readonly onCleared?: () => void;
}

/**
 * How deep the list still counts, as one menu button: the pill carries the depth it holds the
 * list to, and a cross takes it off, as the comparison's pill does. Angular's
 * `RankFloorComponent`, whose doc comment says why it sits on the comparison's line.
 *
 * <p>The menu's first answer is the league's own: how many players a league of this size and
 * these roster slots holds at all, which is the depth at which a player stops being somebody
 * else's bench and starts being a find. The ladder under it is for a reader who wants a rounder
 * number, and the field at the foot for one who has his own.
 *
 * <p>A depth every ranked player already sits inside would cut nobody, so it is drawn pale and
 * does not answer, as a day with nothing to compare with is in the comparison's calendar.
 */
export function RankFloor({
  floor,
  depth = null,
  ranked = 0,
  onPicked,
  onCleared,
}: RankFloorProps) {
  const layout = usePlannerLayout();
  const host = useRef<HTMLElement>(null);
  const menu = useRef<PopoverHandle>(null);

  const on = floor !== null;

  /** Whether a depth leaves anyone out: a floor past the last place ranked is no floor at all. */
  const cuts = (candidate: number | null): boolean =>
    candidate !== null && candidate >= 1 && (ranked === 0 || candidate < ranked);

  /** The rostered depth, while there is one worth offering. */
  const rostered = cuts(depth) ? depth : null;

  /** Whether the depth on the pill is the league's own, so the menu can mark it as the one on. */
  const rosteredPicked = rostered !== null && floor === rostered;

  /**
   * The highest an own number may go: past the last place ranked it would cut nobody. Null while
   * nothing says how many are ranked, where a ceiling would be a guess that holds the reader to
   * the first place in the list.
   */
  const deepest = ranked > 1 ? ranked - 1 : null;

  /**
   * The pill's whole face on a phone, so it and the two movers beside it keep to one line. Null
   * where the sentence fits.
   */
  const short = layout === 'phone' && floor !== null ? `Top ${floor}` : null;

  /** A depth pressed: the list held to it, and the menu closes behind the answer. */
  const pick = (picked: number) => {
    menu.current?.close();
    onPicked?.(picked);
  };

  /**
   * A depth typed. Fields in these menus save as they are typed, so this one does too; a field
   * emptied is the whole list again, which is the same answer the cross gives.
   */
  const onOwn = (event: InputEvent<HTMLInputElement>) => {
    const value = Number(event.currentTarget.value);
    if (!Number.isFinite(value) || value < 1) {
      onCleared?.();
      return;
    }
    const whole = Math.floor(value);
    onPicked?.(deepest === null ? whole : Math.min(whole, deepest));
  };

  /** The cross. It takes the pill's other half off the line, so focus goes back to the pill. */
  const clear = () => {
    onCleared?.();
    host.current?.querySelector<HTMLButtonElement>('.floor-btn')?.focus();
  };

  let face: ReactNode;
  if (short !== null) {
    face = <span className={cx('floor-value')}>{short}</span>;
  } else if (!on) {
    face = <span className={cx('floor-value')}>Any rank</span>;
  } else {
    face = (
      <>
        {/* The word carries the space that parts it from the number, so the two read as one
            phrase; a lead this short tells on a gap laid on top of that space. */}
        <span className={cx('floor-lead')}>Top </span>
        <span className={cx('floor-value')}>{floor}</span>
      </>
    );
  }

  return (
    <app-rank-floor ref={host} className={styles['host']}>
      {/* One pill, drawn as the comparison's is: white in rest, navy with a depth on it, and then
          two buttons in the one pill. The words open the menu; the cross gives the whole list
          back. */}
      <span className={cx('floor')}>
        <Popover
          handle={menu}
          align="start"
          label="Rank cut-off"
          trigger={
            <button type="button" className={cx('floor-btn', on && 'floor-btn--on')}>
              {face}
              <Icon className={cx('chevron')} name="chevron-down" size={14} />
            </button>
          }
        >
          {/* The menu answers "how deep": the league's own depth, then a ladder of round ones,
              then the reader's own number. No title; the pill that opened it has said what it is
              for. */}
          <div className={cx('menu')}>
            {rostered !== null && (
              <>
                <button
                  type="button"
                  className={cx('rostered')}
                  aria-pressed={rosteredPicked}
                  data-popover-initial-focus={rosteredPicked ? '' : undefined}
                  onClick={() => pick(rostered)}
                >
                  Rostered depth ({rostered})
                </button>
                <p className={cx('or')} aria-hidden="true">
                  or
                </p>
              </>
            )}
            <div className={cx('steps')} role="group" aria-label="Rank cut-offs">
              {RANK_FLOOR_STEPS.map((step) => (
                <button
                  key={step}
                  type="button"
                  className={cx('step', floor === step && 'step--picked')}
                  disabled={!cuts(step)}
                  aria-pressed={cuts(step) ? floor === step : undefined}
                  data-popover-initial-focus={floor === step ? '' : undefined}
                  onClick={() => pick(step)}
                >
                  {step}
                </button>
              ))}
            </div>
            <OwnDepth floor={floor} deepest={deepest} onOwn={onOwn} />
          </div>
        </Popover>
        {on && (
          <Tooltip text="Show every rank">
            <button
              type="button"
              className={cx('floor-clear')}
              aria-label="Show every rank"
              onClick={clear}
            >
              <Icon name="close" size={14} />
            </button>
          </Tooltip>
        )}
      </span>
    </app-rank-floor>
  );
}

interface OwnDepthProps {
  readonly floor: number | null;
  readonly deepest: number | null;
  readonly onOwn: (event: InputEvent<HTMLInputElement>) => void;
}

/**
 * The reader's own depth, a component of its own so its value is written when the menu draws it,
 * as Angular's template draws it afresh with its `[value]` binding, and not only when the floor
 * next changes.
 */
function OwnDepth({ floor, deepest, onOwn }: OwnDepthProps) {
  const field = useBoundValue<HTMLInputElement>(floor ?? '');
  return (
    <label className={cx('own')}>
      <span className={cx('own-label')}>Own depth</span>
      <input
        ref={field}
        className={cx('own-input')}
        type="number"
        min="1"
        max={deepest ?? undefined}
        step="1"
        inputMode="numeric"
        placeholder="Any"
        onInput={onOwn}
      />
    </label>
  );
}
