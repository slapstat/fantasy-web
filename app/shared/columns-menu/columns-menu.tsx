import { useState } from 'react';
import {
  GOALIE_SCORING_STAT_KEYS,
  type ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
  type StatKey,
  UTILITY_STAT_KEYS,
  type UtilityStatKey,
} from '../../../src/app/models/stat-key.model';
import { STAT_FULL_NAMES, STAT_LABELS } from '../../../src/app/pipes/stat-names';
import { useBoundValue } from '../bound-value';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import styles from './columns-menu.module.css';

const cx = moduleClasses(styles);

export type StatGroup = 'skater' | 'goalie' | 'utility';

export interface StatOption {
  readonly statKey: StatKey;
  readonly isUtility: boolean;
}

const GROUP_LABELS: Record<StatGroup, string> = {
  skater: 'Skater',
  goalie: 'Goalie',
  utility: 'Utility',
};

const GROUPS: readonly StatGroup[] = ['skater', 'goalie', 'utility'];

export interface ColumnsMenuProps {
  readonly activeScoringColumns: ReadonlySet<ScoringStatKey>;
  readonly activeUtilityColumns: ReadonlySet<UtilityStatKey>;
  /** The league the scoring stats were imported from, which holds them; null while they are the user's. */
  readonly lockedBy?: string | null;
  readonly onScoringToggled?: (statKey: ScoringStatKey) => void;
  readonly onUtilityToggled?: (statKey: UtilityStatKey) => void;
}

/**
 * Which stats the projection carries, labelled **Stats** in the toolbar: Angular's
 * `<app-columns-menu>`, whose comment says why ticking one is not a display choice, why it stays
 * open while several are ticked, and why an imported league (`lockedBy`) holds the skater and
 * goalie stats while the utility columns stay the user's.
 */
export function ColumnsMenu({
  activeScoringColumns,
  activeUtilityColumns,
  lockedBy = null,
  onScoringToggled,
  onUtilityToggled,
}: ColumnsMenuProps) {
  const [group, setGroup] = useState<StatGroup>('skater');
  const [searchTerm, setSearchTerm] = useState('');
  const search = useBoundValue<HTMLInputElement>(searchTerm);

  const visibleOptions = optionsMatching(optionsIn(group), searchTerm);

  const isActive = (option: StatOption): boolean =>
    option.isUtility
      ? activeUtilityColumns.has(option.statKey as UtilityStatKey)
      : activeScoringColumns.has(option.statKey as ScoringStatKey);

  const isLocked = (option: StatOption): boolean => !option.isUtility && lockedBy !== null;

  function toggle(option: StatOption): void {
    if (isLocked(option)) {
      return;
    }
    if (option.isUtility) {
      onUtilityToggled?.(option.statKey as UtilityStatKey);
    } else {
      onScoringToggled?.(option.statKey as ScoringStatKey);
    }
  }

  function selectGroup(next: StatGroup): void {
    setGroup(next);
    setSearchTerm('');
  }

  return (
    <app-columns-menu className={styles['host']}>
      <div className={cx('add-tabs')} role="tablist" aria-label="Stat group">
        {GROUPS.map((each) => (
          <button
            key={each}
            type="button"
            role="tab"
            className={cx('add-tab')}
            aria-selected={group === each}
            onClick={() => selectGroup(each)}
          >
            {GROUP_LABELS[each]}
          </button>
        ))}
      </div>

      <div className={cx('add-search')}>
        <input
          ref={search}
          type="search"
          aria-label="Search stats"
          placeholder="Search stats…"
          onInput={(event) => setSearchTerm(event.currentTarget.value)}
        />
      </div>

      {lockedBy && group !== 'utility' ? (
        <p className={cx('add-locked')}>
          <Icon name="lock" size={14} />
          <span>
            The scoring stats come from <strong>{lockedBy}</strong>. Disconnect the league to change
            them.
          </span>
        </p>
      ) : null}

      <div className={cx('add-list')}>
        {visibleOptions.length > 0 ? (
          visibleOptions.map((option) => (
            <button
              key={option.statKey}
              type="button"
              role="checkbox"
              className={cx('add-row')}
              aria-checked={isActive(option)}
              disabled={isLocked(option)}
              onClick={() => toggle(option)}
            >
              <span className={cx('add-check')} aria-hidden="true">
                <Icon name="check" size={14} />
              </span>
              <span className={cx('add-key')}>{STAT_LABELS[option.statKey]}</span>
              <span className={cx('add-desc')}>{STAT_FULL_NAMES[option.statKey]}</span>
            </button>
          ))
        ) : (
          <p className={cx('add-empty')}>No stats match your search.</p>
        )}
      </div>
    </app-columns-menu>
  );
}

/** The stats a group offers, in the order the table runs them. */
function optionsIn(group: StatGroup): StatOption[] {
  switch (group) {
    case 'skater':
      return SKATER_SCORING_STAT_KEYS.map((statKey) => ({ statKey, isUtility: false }));
    case 'goalie':
      return GOALIE_SCORING_STAT_KEYS.map((statKey) => ({ statKey, isUtility: false }));
    case 'utility':
      return UTILITY_STAT_KEYS.map((statKey) => ({ statKey, isUtility: true }));
  }
}

/** The options whose full name or abbreviation holds what was typed, case aside. */
function optionsMatching(options: StatOption[], searchTerm: string): StatOption[] {
  const term = searchTerm.trim().toLowerCase();
  if (!term) {
    return options;
  }
  return options.filter(
    (option) =>
      STAT_FULL_NAMES[option.statKey].toLowerCase().includes(term) ||
      STAT_LABELS[option.statKey].toLowerCase().includes(term),
  );
}
