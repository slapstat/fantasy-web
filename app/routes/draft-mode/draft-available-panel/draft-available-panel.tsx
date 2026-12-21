import { memo, useCallback, useLayoutEffect, useRef } from 'react';
import { DEFAULT_DECIMAL_SETTINGS } from '../../../../src/app/draft-projection/projection-settings-section/model';
import type { TierStripEntry } from '../../../../src/app/draft-mode/tier-strip';
import { isAllSkaters } from '../../../../src/app/models/position.model';
import type {
  PositionFilter,
  Projection,
  ScoredProjection,
  ScoringType,
} from '../../../../src/app/models/projection.model';
import {
  GOALIE_STAT_KEYS,
  type ScoringStatKey,
  SKATER_STAT_KEYS,
  type StatKey,
} from '../../../../src/app/models/stat-key.model';
import { STAT_FULL_NAMES, STAT_LABELS } from '../../../../src/app/pipes/stat-names';
import type { TierBadge } from '../../../../src/app/services/tier';
import { useBoundValue } from '../../../shared/bound-value';
import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import { statInfo, tierRules } from '../draft-model';
import { PlayerAvatar } from '../player-avatar/player-avatar';
import { useDraftPlayerLookup } from '../player-lookup';
import { PlayerPositionChips } from '../player-position-chips/player-position-chips';
import styles from './draft-available-panel.module.css';

const cx = moduleClasses(styles);

export interface EditingPickInfo {
  overall: number;
  teamName: string;
  mine: boolean;
}

export interface DraftAvailablePanelProps {
  readonly editingInfo: EditingPickInfo | null;
  readonly searchTerm: string;
  readonly positionFilters: readonly { value: PositionFilter; label: string }[];
  readonly selectedPositions: readonly PositionFilter[];
  readonly showStats: boolean;
  readonly pageSizeOptions: readonly { label: string; value: number }[];
  readonly pageSize: number;
  readonly scoreHeading: string;
  readonly visibleAvailable: readonly ScoredProjection[];
  /** Each player's place on the whole board, drafted players counted; see the draft page. */
  readonly boardRanks?: ReadonlyMap<number, number>;
  readonly availableCount: number;
  readonly hasMore: boolean;
  readonly isMyPick: boolean;
  readonly isComplete: boolean;
  readonly locked?: boolean;
  readonly scoringType: ScoringType;
  readonly statColumns: readonly ScoringStatKey[];
  /** Tier chip per player, empty while the tier feature is off. */
  readonly tierBadges?: ReadonlyMap<number, TierBadge>;
  /** The best tier still available per position. Empty while the tier feature is off. */
  readonly tierStrip?: readonly TierStripEntry[];
  readonly onSearchChange?: (term: string) => void;
  readonly onPositionFilterToggle?: (filter: PositionFilter) => void;
  readonly onStatsToggle?: (on: boolean) => void;
  readonly onPageSizeChange?: (size: number) => void;
  readonly onShowMore?: () => void;
  readonly onDraft?: (playerId: number) => void;
  readonly onReplace?: (playerId: number) => void;
  readonly onCancelEdit?: () => void;
}

/** Angular's input defaults, one instance each, as an input's default is. */
const NO_RANKS: ReadonlyMap<number, number> = new Map();
const NO_BADGES: ReadonlyMap<number, TierBadge> = new Map();
const NO_TIERS: readonly TierStripEntry[] = [];

/**
 * The players still on the board, best first, with the search, the position chips and the view
 * options over them, and a Draft button each (Pick while a pick is being changed): Angular's
 * `<app-draft-available-panel>`.
 */
export function DraftAvailablePanel({
  editingInfo,
  searchTerm,
  positionFilters,
  selectedPositions,
  showStats,
  pageSizeOptions,
  pageSize,
  scoreHeading,
  visibleAvailable,
  boardRanks = NO_RANKS,
  availableCount,
  hasMore,
  isMyPick,
  isComplete,
  locked = false,
  scoringType,
  statColumns,
  tierBadges = NO_BADGES,
  tierStrip = NO_TIERS,
  onSearchChange,
  onPositionFilterToggle,
  onStatsToggle,
  onPageSizeChange,
  onShowMore,
  onDraft,
  onReplace,
  onCancelEdit,
}: DraftAvailablePanelProps) {
  const lookup = useDraftPlayerLookup();
  const search = useBoundValue<HTMLInputElement>(searchTerm);
  // The rows are drawn again only when their own props change (`AvailableRow`), so a press of a
  // position chip draws the rows it adds and no other: they are handed handlers that stay the
  // same, which call the latest the page gave.
  const latest = useRef({ onDraft, onReplace });
  useLayoutEffect(() => {
    latest.current = { onDraft, onReplace };
  });
  const draft = useCallback((playerId: number) => latest.current.onDraft?.(playerId), []);
  const replace = useCallback((playerId: number) => latest.current.onReplace?.(playerId), []);

  function isPositionSelected(filter: PositionFilter): boolean {
    return filter === 'SKATER'
      ? isAllSkaters(selectedPositions)
      : selectedPositions.includes(filter);
  }

  function tierStripTooltip(entry: TierStripEntry): string {
    const group = tierRules.peerGroup(entry.position, entry.remaining);
    const left = `${entry.remaining} ${group} left in tier ${entry.tier}.`;
    return entry.needed ? left : `${left} No open slot for one.`;
  }

  return (
    <app-draft-available-panel>
      <section className={cx('available-panel')}>
        <div className={cx('available-header')}>
          {editingInfo ? (
            <span className={cx('edit-banner')}>
              {`Replacing pick #${editingInfo.overall} · `}
              <strong>{editingInfo.mine ? 'You' : editingInfo.teamName}</strong>
              <button
                type="button"
                className={cx('btn btn-secondary btn-sm')}
                onClick={() => onCancelEdit?.()}
              >
                Cancel
              </button>
            </span>
          ) : (
            <h2>
              Available players <span className={cx('available-count')}>{availableCount}</span>
            </h2>
          )}
        </div>
        <div className={cx('available-toolbar')}>
          <label className={cx('search-field')}>
            <span className={cx('search-icon')}>
              <Icon name="search" />
            </span>
            {/* Angular's `[value]`: written when the page's term changes, not on every keystroke. */}
            <input
              ref={search}
              type="search"
              className={cx('search-input')}
              placeholder="Search player…"
              aria-label="Search player"
              onChange={(event) => onSearchChange?.(event.currentTarget.value)}
            />
          </label>
          <div className={cx('toolbar-row')}>
            <div className={cx('filter-chips')} role="group" aria-label="Position">
              {positionFilters.map((filter) => {
                const selected = isPositionSelected(filter.value);
                return (
                  <button
                    key={filter.value}
                    type="button"
                    className={cx('filter-chip', selected && 'active')}
                    aria-pressed={selected}
                    onClick={() => onPositionFilterToggle?.(filter.value)}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>
            <div className={cx('view-options')}>
              <label className={cx('stats-toggle')}>
                {/* Angular's `[checked]` follows the page's own switch, which only this box
                    changes. */}
                <input
                  type="checkbox"
                  className={cx('stats-checkbox')}
                  checked={showStats}
                  onChange={(event) => onStatsToggle?.(event.currentTarget.checked)}
                />
                Show stats
              </label>
              <label className={cx('page-size')}>
                <span className={cx('page-size-label')}>Rows</span>
                {/* Angular's `[selected]` on each option follows the page's own size, which only
                    this select changes. */}
                <select
                  className={cx('page-size-select')}
                  value={String(pageSize)}
                  onChange={(event) => onPageSizeChange?.(Number(event.currentTarget.value))}
                >
                  {pageSizeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>
        {tierStrip.length > 0 && (
          <div className={cx('tier-strip')}>
            <span className={cx('tier-strip-label')}>Best tier left</span>
            {tierStrip.map((entry) => (
              <Tooltip key={entry.position} text={tierStripTooltip(entry)}>
                <span
                  className={cx(
                    'tier-strip-entry',
                    !entry.needed && 'tier-strip-entry--filled',
                    entry.needed && entry.remaining <= 2 && 'tier-strip-entry--thin',
                  )}
                >
                  <span className={cx('tier-strip-pos')}>{entry.position}</span>
                  <span className={cx('tier-strip-tier')}>{`T${entry.tier}`}</span>
                  <span className={cx('tier-strip-count')}>{`${entry.remaining} left`}</span>
                </span>
              </Tooltip>
            ))}
          </div>
        )}
        {availableCount ? (
          <>
            <div
              className={cx(
                'available-list',
                !lookup.showAvatars && 'available-list--no-avatars',
                locked && !editingInfo && 'available-list--no-actions',
              )}
            >
              <div className={cx('available-list-head')}>
                <span className={cx('score-heading')}>{scoreHeading}</span>
              </div>
              {visibleAvailable.map((sp, i) => {
                const playerId = sp.projection.playerId;
                const badge = tierBadges.get(playerId);
                return (
                  <AvailableRow
                    key={playerId}
                    scored={sp}
                    rank={boardRanks.get(playerId) ?? i + 1}
                    badgeLabel={badge?.label ?? null}
                    badgeTooltip={badge?.tooltip ?? null}
                    showStats={showStats}
                    statColumns={statColumns}
                    scoringType={scoringType}
                    editing={!!editingInfo}
                    locked={locked}
                    isMyPick={isMyPick}
                    isComplete={isComplete}
                    onDraft={draft}
                    onReplace={replace}
                  />
                );
              })}
            </div>
            {hasMore && (
              <button
                type="button"
                className={cx('btn btn-secondary btn-sm show-more')}
                onClick={() => onShowMore?.()}
              >
                {`Show more (${availableCount - visibleAvailable.length} more)`}
              </button>
            )}
          </>
        ) : (
          <p className={cx('available-empty')}>No available players match.</p>
        )}
      </section>
    </app-draft-available-panel>
  );
}

interface AvailableRowProps {
  readonly scored: ScoredProjection;
  readonly rank: number;
  readonly badgeLabel: string | null;
  readonly badgeTooltip: string | null;
  readonly showStats: boolean;
  readonly statColumns: readonly ScoringStatKey[];
  readonly scoringType: ScoringType;
  /** A pick is being changed: the row offers Pick in place of Draft. */
  readonly editing: boolean;
  readonly locked: boolean;
  readonly isMyPick: boolean;
  readonly isComplete: boolean;
  readonly onDraft: (playerId: number) => void;
  readonly onReplace: (playerId: number) => void;
}

/** One available player: Angular's `@for` row, drawn again only when its own props change. */
const AvailableRow = memo(function AvailableRow({
  scored,
  rank,
  badgeLabel,
  badgeTooltip,
  showStats,
  statColumns,
  scoringType,
  editing,
  locked,
  isMyPick,
  isComplete,
  onDraft,
  onReplace,
}: AvailableRowProps) {
  const lookup = useDraftPlayerLookup();
  const playerId = scored.projection.playerId;
  return (
    <div className={cx('available-row')}>
      <span className={cx('row-rank')}>{rank}</span>
      <PlayerAvatar playerId={playerId} />
      <span className={cx('row-name')}>{lookup.name(playerId)}</span>
      <span className={cx('row-sub')}>
        <PlayerPositionChips playerId={playerId} />
        <span className={cx('row-team')}>{lookup.team(playerId)}</span>
        {badgeLabel !== null && (
          <Tooltip text={badgeTooltip}>
            <span className={cx('tier-chip')}>{badgeLabel}</span>
          </Tooltip>
        )}
      </span>
      {showStats && (
        <div className={cx('row-stats')}>
          {statStrip(scored.projection, statColumns).map((stat) => (
            <Tooltip key={stat.key} text={statTooltip(stat.key)}>
              <span className={cx('stat-chip')}>
                <span className={cx('stat-key')}>{STAT_LABELS[stat.key]}</span>
                <span className={cx('stat-value')}>{stat.value}</span>
              </span>
            </Tooltip>
          ))}
        </div>
      )}
      <span className={cx('row-score')}>{scoreLabel(scored, scoringType)}</span>
      {/* Keyed apart, as Angular's `@if`/`@else if` makes each button anew: one reused would
          keep the focus and fade between the two looks. */}
      {editing ? (
        <button
          key="pick"
          type="button"
          className={cx('btn btn-primary btn-sm row-draft')}
          onClick={() => onReplace(playerId)}
        >
          Pick
        </button>
      ) : (
        !locked && (
          <button
            key="draft"
            type="button"
            className={cx(
              'btn btn-sm row-draft',
              isMyPick && 'btn-primary',
              !isMyPick && 'btn-secondary',
            )}
            disabled={isComplete}
            aria-label={'Draft: ' + lookup.name(playerId)}
            onClick={() => onDraft(playerId)}
          >
            Draft
          </button>
        )
      )}
    </div>
  );
});

function scoreLabel(scoredProjection: ScoredProjection, scoringType: ScoringType): string {
  return scoringType === 'points'
    ? scoredProjection.score.fantasyPoints.toFixed(1)
    : scoredProjection.score.zScore.toFixed(2);
}

function statStrip(
  projection: Projection,
  statColumns: readonly ScoringStatKey[],
): { key: ScoringStatKey; value: string }[] {
  const stats = { ...projection.stats.utility, ...projection.stats.scoring } as Record<
    string,
    number
  >;
  const applicable = projection.type === 'skater' ? SKATER_STAT_KEYS : GOALIE_STAT_KEYS;
  return statColumns
    .filter((key) => (applicable as readonly string[]).includes(key))
    .map((key) => {
      // A rate is written as the editor writes it (SV% .915, GAA 2.45, SH% 12.5); a count stays
      // whole, since the strip has no room for the model's fractions.
      const decimals = statInfo.isRateStat(key) ? DEFAULT_DECIMAL_SETTINGS[key] : 0;
      return { key, value: (stats[key] ?? 0).toFixed(decimals) };
    });
}

/** Angular's `statTooltip` pipe: a stat's full name, where its label does not already say it. */
function statTooltip(key: StatKey): string | null {
  const fullName = STAT_FULL_NAMES[key];
  return fullName === STAT_LABELS[key] ? null : fullName;
}
