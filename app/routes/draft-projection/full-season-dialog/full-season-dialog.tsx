import { useLayoutEffect, useState } from 'react';
import { useBoundValue } from '../../../shared/bound-value';
import { moduleClasses } from '../../../shared/class-names';
import { HelpTip } from '../../../shared/help-tip/help-tip';
import { openPopovers } from '../../../shared/popover/open-popovers';
import styles from './full-season-dialog.module.css';

const cx = moduleClasses(styles);

/** What "Set to 84 games" is asked to do: Angular exports it from the component's file. */
export interface FullSeasonConfig {
  scaleStats: boolean;
  minGamesToScale: number;
  scaleGoalies: boolean;
}

export interface FullSeasonDialogProps {
  readonly onConfirm?: (config: FullSeasonConfig) => void;
  /** Cancel, the only way out: Escape does not close this question. */
  readonly onCancelled?: () => void;
}

const SCALING_TOOLTIP = "Overwrites GP you edited by hand; rate stats don't change.";

/**
 * The "Set to 84 games?" question asked before the one-click full season: Angular's
 * `<app-full-season-dialog>`, whose comment says why scaling has a games-played minimum and why
 * goalies are opted out by default and warned about when opted in.
 *
 * Built by hand as Angular's is, rather than on `Dialog`: it is an `alertdialog` with a
 * description, and nothing on the page closes it but its own buttons (no Escape, as Angular's
 * has none; docs/REACT-MIGRATION.md, Quirks, "Dialogs and Escape"). The focus stays where it was.
 */
export function FullSeasonDialog({ onConfirm, onCancelled }: FullSeasonDialogProps) {
  const [scaleStats, setScaleStats] = useState(true);
  const [minGamesToScale, setMinGamesToScale] = useState(20);
  const [scaleGoalies, setScaleGoalies] = useState(false);

  // Opened from the GP column's menu, which would otherwise stay open behind this. Angular's
  // constructor does it; this runs before the dialog is first painted.
  useLayoutEffect(() => {
    openPopovers.closeAll();
  }, []);

  function onMinGamesInput(value: string): void {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      setMinGamesToScale(Math.max(0, Math.round(parsed)));
    }
  }

  function confirm(): void {
    onConfirm?.({ scaleStats, minGamesToScale, scaleGoalies });
  }

  return (
    <app-full-season-dialog>
      <div className={cx('dialog-backdrop')}>
        <div
          className={cx('dialog-card')}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="full-season-title"
          aria-describedby="full-season-body"
        >
          <h2 id="full-season-title" className={cx('dialog-title')}>
            Set to 84 games?
          </h2>
          <p id="full-season-body" className={cx('dialog-body')}>
            Goalie totals stay unchanged.
          </p>

          <div className={cx('scale-option')}>
            <div className={cx('scale-toggle-row')}>
              <label className={cx('scale-toggle')}>
                <input
                  type="checkbox"
                  checked={scaleGoalies}
                  aria-describedby={scaleGoalies ? 'full-season-goalie-warning' : undefined}
                  onChange={() => setScaleGoalies((enabled) => !enabled)}
                />
                <span>Scale goalies to 84 games too</span>
              </label>
            </div>

            {scaleGoalies ? (
              <p id="full-season-goalie-warning" className={cx('option-warning')} role="alert">
                Only for projections built on 82 games. The AI projection already uses 84.
              </p>
            ) : null}
          </div>

          <div className={cx('scale-option')}>
            <div className={cx('scale-toggle-row')}>
              <label className={cx('scale-toggle')}>
                <input
                  type="checkbox"
                  checked={scaleStats}
                  onChange={() => setScaleStats((enabled) => !enabled)}
                />
                <span>Scale each player's stats with games played</span>
              </label>
              <HelpTip label="What scaling does" text={SCALING_TOOLTIP} />
            </div>

            {scaleStats ? (
              <div className={cx('min-games-row')}>
                <label htmlFor="full-season-min-games">Only scale players with at least</label>
                <MinGamesField value={minGamesToScale} onInput={onMinGamesInput} />
                <span>games played</span>
              </div>
            ) : null}
          </div>

          <div className={cx('dialog-actions')}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onCancelled?.()}
            >
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={confirm}>
              Set to 84 games
            </button>
          </div>
        </div>
      </div>
    </app-full-season-dialog>
  );
}

/**
 * The minimum's box, as Angular's `[value]` binding writes it: when the minimum changes, and as
 * the box is drawn again with scaling turned back on (a component of its own, so the binding
 * comes and goes with the box). What is typed is read on every `input`, as Angular's handler is.
 */
function MinGamesField({
  value,
  onInput,
}: {
  readonly value: number;
  readonly onInput: (value: string) => void;
}) {
  const field = useBoundValue<HTMLInputElement>(value);
  return (
    <input
      ref={field}
      id="full-season-min-games"
      type="number"
      min="0"
      onInput={(event) => onInput(event.currentTarget.value)}
    />
  );
}
