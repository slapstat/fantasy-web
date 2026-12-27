import { useRef, useState } from 'react';
import type { DecimalStatKey } from '../../../src/app/draft-projection/projection-settings-section/model';
import type {
  ActiveColumns,
  ScoringType,
  SortColumn,
  SortDirection,
} from '../../../src/app/models/projection.model';
import type { ScoringStatKey } from '../../../src/app/models/stat-key.model';
import type { SharedRow } from '../../../src/app/shared-projection/shared-board-rows';
import { moduleClasses } from '../../shared/class-names';
import { usePinnedTableHeader } from '../../shared/pinned-table-header/pinned-table-header';
import { PlayerRow } from '../../shared/player-projections-table/player-row/player-row';
import { ProjectionsTableHeader } from '../../shared/projections-table-header/projections-table-header';
import { RowSpacer, useRowWindow } from '../../shared/row-window/row-window';
import { useTableScroll } from '../../shared/table-scroll/table-scroll';
import styles from './shared-projection.module.css';

const cx = moduleClasses(styles);

export interface SharedBoardTableProps {
  /** The rows the current step shows, in order; only those near the screen are drawn. */
  readonly rows: readonly SharedRow[];
  /** The place on screen of each player, by id. */
  readonly places: ReadonlyMap<number, number>;
  /** The whole board in its published order, where the published rank would only repeat the place. */
  readonly inPublishedOrder: boolean;
  readonly rookieIds: ReadonlySet<number>;
  readonly showHeadshots: boolean;
  readonly activeColumns: ActiveColumns;
  readonly scoringType: ScoringType;
  readonly statWeights: Record<ScoringStatKey, number>;
  readonly decimalSettings: Record<DecimalStatKey, number>;
  readonly sortColumn: SortColumn;
  readonly sortDirection: SortDirection;
  readonly onSort: (column: SortColumn) => void;
}

/**
 * The shared board's table, a component of its own so that scrolling it draws the table again and
 * nothing around it (`useRowWindow`).
 */
export function SharedBoardTable({
  rows,
  places,
  inPublishedOrder,
  rookieIds,
  showHeadshots,
  activeColumns,
  scoringType,
  statWeights,
  decimalSettings,
  sortColumn,
  sortDirection,
  onSort,
}: SharedBoardTableProps) {
  const [wrapper, setWrapper] = useState<HTMLDivElement | null>(null);
  usePinnedTableHeader(wrapper);
  useTableScroll(wrapper, 'Player projections');
  const drawnRows = useRef<HTMLTableSectionElement>(null);
  const drawn = useRowWindow(rows, drawnRows);

  return (
    <div className={cx('table-scroll')}>
      <div className={cx('table-wrapper table-wrapper--compact-identity')} ref={setWrapper}>
        <table aria-rowcount={rows.length + 1}>
          {/* `showWeights`: a visitor cannot open the settings this board was scored with, so the
              weights behind its totals are said on the board itself or nowhere. */}
          <ProjectionsTableHeader
            activeColumns={activeColumns}
            scoringType={scoringType}
            statWeights={statWeights}
            decimalSettings={decimalSettings}
            sortColumn={sortColumn}
            sortDirection={sortDirection}
            readonly={true}
            showWeights={true}
            onSort={onSort}
          />
          {/* Only the rows near the screen are drawn (see useRowWindow); the spacers stand in for
              the rest, so the table keeps its full height. */}
          <RowSpacer height={drawn.before} className={cx('row-spacer')} />
          <tbody ref={drawnRows}>
            {drawn.rows.map((row, i) => (
              <PlayerRow
                key={row.shared.playerId}
                ariaRowIndex={drawn.start + i + 2}
                positionRank={places.get(row.shared.playerId) ?? row.shared.rank}
                totalRank={inPublishedOrder ? null : row.shared.rank}
                projection={row.projection}
                playerScore={row.score}
                player={row.player}
                showHeadshot={showHeadshots}
                activeColumns={activeColumns}
                scoringType={scoringType}
                decimalSettings={decimalSettings}
                rookie={rookieIds.has(row.shared.playerId)}
                readonly={true}
              />
            ))}
          </tbody>
          <RowSpacer height={drawn.after} className={cx('row-spacer')} />
        </table>
      </div>
    </div>
  );
}
