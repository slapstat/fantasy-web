import { Fragment } from 'react';
import {
  isHandRanked,
  type ManualRanking,
  PROJECTED_RANKING,
  type RankedPlayerType,
  type RankingMode,
  withMode,
} from '../../../../src/app/models/manual-ranking';
import { moduleClasses } from '../../class-names';
import { useLinkedState } from '../../linked-state';
import styles from './ranking-menu.module.css';

const cx = moduleClasses(styles);

interface RankingRow {
  readonly type: RankedPlayerType;
  readonly label: string;
}

const ROWS: readonly RankingRow[] = [
  { type: 'skater', label: 'Skaters' },
  { type: 'goalie', label: 'Goalies' },
];

export interface RankingMenuProps {
  /** Angular's `[(ranking)]`: the caller's, or every type projected where none is given. */
  readonly ranking?: ManualRanking;
  readonly onRankingChange?: (ranking: ManualRanking) => void;
  /** The type the table can be ordered in right now, if any: see the table's `rankableType`. */
  readonly rankableType?: RankedPlayerType | null;
  readonly onRankRequested?: (type: RankedPlayerType) => void;
}

/**
 * Whether each half of the pool is ordered by its projections or by the owner: Angular's
 * `<app-ranking-menu>`, whose comment says why the choice is split by player type.
 *
 * Angular's `model` is a value and its `onRankingChange`: the caller's ranking until the menu
 * sets its own and says so, and the caller's again once the caller gives a new one.
 */
export function RankingMenu({
  ranking: rankingInput = PROJECTED_RANKING,
  onRankingChange,
  rankableType = null,
  onRankRequested,
}: RankingMenuProps) {
  const [ranking, setOwnRanking] = useLinkedState([rankingInput], () => rankingInput);

  const modeOf = (type: RankedPlayerType): RankingMode => ranking[type].mode;

  function select(type: RankedPlayerType, mode: RankingMode): void {
    if (modeOf(type) === mode) {
      return;
    }
    const next = withMode(ranking, type, mode);
    setOwnRanking(next);
    onRankingChange?.(next);
    if (mode === 'manual') {
      onRankRequested?.(type);
    }
  }

  /** Hand ranked, but not in a view where the places on screen are the ones being typed. */
  const needsItsOwnView = (type: RankedPlayerType): boolean =>
    isHandRanked(ranking, type) && rankableType !== type;

  const anyHandRanked = ROWS.some((row) => isHandRanked(ranking, row.type));

  return (
    <app-ranking-menu className={styles['host']}>
      <p className={cx('menu-title')}>Ranking</p>

      {ROWS.map((row) => (
        <Fragment key={row.type}>
          <div className={cx('menu-field')}>
            <span className={cx('field-label')}>{row.label}</span>
            <div className={cx('segmented')} role="group" aria-label={row.label + ' ranking'}>
              <button
                type="button"
                aria-pressed={modeOf(row.type) === 'projected'}
                onClick={() => select(row.type, 'projected')}
              >
                Projected
              </button>
              <button
                type="button"
                aria-pressed={modeOf(row.type) === 'manual'}
                onClick={() => select(row.type, 'manual')}
              >
                My order
              </button>
            </div>
          </div>
          {needsItsOwnView(row.type) ? (
            <button
              type="button"
              className={cx('menu-item')}
              onClick={() => onRankRequested?.(row.type)}
            >
              Show {row.label.toLowerCase()} to rank them
            </button>
          ) : null}
        </Fragment>
      ))}

      {anyHandRanked ? (
        <p className={cx('menu-note')}>Type a place in the # column to move a player there.</p>
      ) : null}
    </app-ranking-menu>
  );
}
