import { Fragment, memo, useMemo, useState } from 'react';
import type { ScheduledGame } from '../../../../src/app/api/models/scheduled-game';
import {
  formatDay,
  matchupTier,
  parseDate,
  type PlannerTeamRow,
  rankTier,
  type Tier,
} from '../../../../src/app/streamer-planner/planner-schedule-core';
import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { TeamLogo } from '../../../shared/team-logo/team-logo';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import styles from './team-schedules.module.css';

const cx = moduleClasses(styles);

/** A column the table sorts by. */
export type TeamSortKey =
  | 'team'
  | 'score'
  | 'games'
  | 'homeGames'
  | 'awayGames'
  | 'offNightGames'
  | 'backToBacks'
  | 'favourable'
  | 'unfavourable';

export interface TeamColumn {
  readonly key: TeamSortKey;
  readonly label: string;
  readonly tooltip: string;
}

export const TEAM_COLUMNS: readonly TeamColumn[] = [
  { key: 'score', label: 'Score', tooltip: 'Streaming score (higher is a better schedule)' },
  { key: 'games', label: 'GP', tooltip: 'Games on the nights counted' },
  { key: 'homeGames', label: 'Home', tooltip: 'Home games' },
  { key: 'awayGames', label: 'Away', tooltip: 'Away games' },
  { key: 'offNightGames', label: 'Off', tooltip: 'Games on an off-night' },
  { key: 'backToBacks', label: 'B2B', tooltip: 'Second games of a back-to-back' },
  { key: 'favourable', label: 'Fav', tooltip: 'Games against a favourable opponent' },
  { key: 'unfavourable', label: 'Unfav', tooltip: 'Games against an unfavourable opponent' },
];

export interface TeamSchedulesProps {
  readonly rows: readonly PlannerTeamRow[];
}

/**
 * Every team's schedule over the nights counted, best first, one row a team. A row opens to the
 * games behind its numbers, tinted by how many goals the opponent concedes. Angular's
 * `TeamSchedulesComponent`: it keeps its own sort and its open row, as Angular's signals did.
 */
export const TeamSchedules = memo(function TeamSchedules({ rows }: TeamSchedulesProps) {
  const [sortKey, setSortKey] = useState<TeamSortKey>('score');
  const [descending, setDescending] = useState(true);
  /** The team whose games are open, if any. */
  const [expanded, setExpanded] = useState<string | null>(null);

  const sorted = useMemo(() => sortTeams(rows, sortKey, descending), [rows, sortKey, descending]);

  /** Sorts by a column, best first; the same column again turns the order round. */
  const sort = (key: TeamSortKey) => {
    if (sortKey === key) {
      setDescending((was) => !was);
      return;
    }
    setSortKey(key);
    setDescending(key !== 'team');
  };

  const ariaSort = (key: TeamSortKey): 'ascending' | 'descending' | undefined => {
    if (sortKey !== key) {
      return undefined;
    }
    return descending ? 'descending' : 'ascending';
  };

  const toggle = (team: string) => setExpanded((open) => (open === team ? null : team));

  const arrow = descending ? 'arrow-down' : 'arrow-up';

  return (
    <app-team-schedules>
      {/* What a green or red game, and the Fav and Unfav columns, mean: the colour alone, with no
          figure behind it, since how many goals an opponent allows is more than a streamer needs. */}
      <p className={cx('legend')}>
        <span className={cx('legend-item legend-item--good')}>
          <span className={cx('legend-swatch')} aria-hidden="true" />
          Favourable opponent
        </span>
        <span className={cx('legend-item legend-item--bad')}>
          <span className={cx('legend-swatch')} aria-hidden="true" />
          Unfavourable opponent
        </span>
      </p>
      <div className={cx('table-scroll')}>
        <table className={cx('team-table')}>
          <thead>
            <tr>
              <th scope="col" className={cx('team-col')} aria-sort={ariaSort('team')}>
                <button type="button" className={cx('sort')} onClick={() => sort('team')}>
                  Team
                  {sortKey === 'team' ? <Icon name={arrow} size={14} /> : null}
                </button>
              </th>
              {TEAM_COLUMNS.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cx('num')}
                  aria-sort={ariaSort(column.key)}
                >
                  <Tooltip text={column.tooltip}>
                    <button type="button" className={cx('sort')} onClick={() => sort(column.key)}>
                      {sortKey === column.key ? <Icon name={arrow} size={14} /> : null}
                      {column.label}
                    </button>
                  </Tooltip>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const open = expanded === row.team;
              return (
                <Fragment key={row.team}>
                  <tr className={cx(open && 'open') || undefined}>
                    <th scope="row" className={cx('team-col')}>
                      <button
                        type="button"
                        className={cx('team-toggle')}
                        aria-expanded={open}
                        onClick={() => toggle(row.team)}
                      >
                        <span
                          className={cx('rank')}
                          data-tier={rankTier(row.rank, rows.length) ?? undefined}
                        >
                          {row.rank}
                        </span>
                        <TeamLogo className={cx('team-logo')} team={row.team} />
                        <span className={cx('team-name')}>{row.team}</span>
                        <Icon className={cx('chevron')} name="chevron-down" size={14} />
                      </button>
                    </th>
                    <td className={cx('num score')}>{row.score.toFixed(2)}</td>
                    <td className={cx('num')}>{row.games}</td>
                    <td className={cx('num')}>{row.homeGames}</td>
                    <td className={cx('num')}>{row.awayGames}</td>
                    <td className={cx('num')}>{row.offNightGames}</td>
                    <td className={cx('num')}>{row.backToBacks}</td>
                    <td className={cx('num fav', row.favourable === 0 && 'nil')}>
                      {row.favourable}
                    </td>
                    <td className={cx('num unfav', row.unfavourable === 0 && 'nil')}>
                      {row.unfavourable}
                    </td>
                  </tr>
                  {open ? (
                    <tr className={cx('games-row')}>
                      <td colSpan={9}>
                        {row.schedule.length === 0 ? (
                          <p className={cx('no-games')}>No games on the nights counted.</p>
                        ) : (
                          <ul className={cx('games')}>
                            {row.schedule.map((game) => (
                              <GameItem key={game.date} game={game} />
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </app-team-schedules>
  );
});

/** One game behind a team's numbers, tinted by its opponent. */
function GameItem({ game }: { readonly game: ScheduledGame }) {
  const tier = matchupTier(game);
  return (
    <li className={cx('game', game.offNight && 'off-night')} data-tier={tier ?? undefined}>
      <span className={cx('game-day')}>{gameDay(game)}</span>
      <TeamLogo className={cx('game-logo')} team={game.opponent} />
      <span className={cx('game-opponent')}>
        {`${game.home ? 'vs' : 'at'} ${game.opponent ?? 'TBD'}`}
      </span>
      {tierWords(tier)}
      {game.backToBack ? <span className={cx('game-tag')}>B2B</span> : null}
      {game.offNight ? <span className={cx('game-tag')}>Off</span> : null}
    </li>
  );
}

/** The tint said in words, for a screen reader: Angular's `@switch (matchupTier(game))`. */
function tierWords(tier: Tier) {
  switch (tier) {
    case 'good':
      return <span className={cx('sr-only')}>, favourable opponent</span>;
    case 'bad':
      return <span className={cx('sr-only')}>, unfavourable opponent</span>;
    default:
      return null;
  }
}

/** The teams in the order asked for; level on the column, the better-ranked team, then the alphabet. */
function sortTeams(
  rows: readonly PlannerTeamRow[],
  key: TeamSortKey,
  descending: boolean,
): readonly PlannerTeamRow[] {
  const direction = descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const order = key === 'team' ? a.team.localeCompare(b.team) : compareNumbers(a[key], b[key]);
    // Level on the column, the better-ranked team first, then the alphabet.
    return order * direction || a.rank - b.rank || a.team.localeCompare(b.team);
  });
}

/** "Mon, Oct 12", in UTC as every date of the planner is (`planner-schedule-core.ts`). */
function gameDay(game: ScheduledGame): string {
  const weekday = parseDate(game.date).toLocaleDateString('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  });
  return `${weekday}, ${formatDay(game.date)}`;
}

function compareNumbers(a: number, b: number): number {
  return a - b;
}
