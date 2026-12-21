import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  formatIce,
  formatIceChange,
  formatShare,
  formatShareChange,
  lineLabel,
  rankRoleChanges,
  RECENT_GAME_OPTIONS,
  type RoleDirection,
  type RoleMeasure,
  type RolePosition,
} from '../../../src/app/role-changes/role-changes.model';
import { authGuard, roleChangesEnabledGuard } from '../../session/guards';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { HelpTip } from '../../shared/help-tip/help-tip';
import { Icon } from '../../shared/icon/icon';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { useBoundValue } from '../../shared/bound-value';
import { TeamLogo } from '../../shared/team-logo/team-logo';
import type { Route } from './+types/role-changes';
import { roleChanges, roleChangesKeys } from './role-changes-api';
import styles from './role-changes.module.css';

const cx = moduleClasses(styles);

/**
 * Angular's route guards for `/role-changes`, in its order (`authGuard`, then
 * `roleChangesEnabledGuard`), before the page is drawn (`session/guards.ts`).
 */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await authGuard(request);
  return roleChangesEnabledGuard();
}

const POSITION_OPTIONS: readonly RolePosition[] = ['all', 'F', 'D'];
const MIN_GAME_OPTIONS = [1, 2, 3] as const;

/**
 * Role Changes (`/role-changes`): Angular's `RoleChangesComponent`, whose comment says what the
 * page is — skaters whose job at their club just changed, read off their ice — and why rising is
 * the default.
 */
export default function RoleChanges() {
  const [recentGames, setRecentGames] = useState<number>(5);
  const [direction, setDirection] = useState<RoleDirection>('rising');
  const [measure, setMeasure] = useState<RoleMeasure>('ice');
  const [position, setPosition] = useState<RolePosition>('all');
  const [search, setSearch] = useState('');
  const [minGames, setMinGames] = useState<number>(2);
  const searchField = useBoundValue<HTMLInputElement>(search);

  /** Angular's `measured` resource: read on each visit, and again for another stretch of games. */
  const measured = useQuery({
    queryKey: roleChangesKeys.measured(recentGames),
    queryFn: () => roleChanges(recentGames),
    gcTime: 0,
  });

  const rows = rankRoleChanges(measured.data?.players ?? [], {
    direction,
    measure,
    position,
    search,
    minGames,
  });

  return (
    <app-role-changes>
      <div className={cx('role-changes')}>
        <div className={cx('page-header')}>
          <h1>Role Changes</h1>
          <HelpTip
            label="What this page shows"
            text="Skaters whose ice time or power-play role changed over their team's last few games, compared with their earlier games this season (or last season, until a player has five games this season). The lineup column shows where the lineup page listed him before and now."
          />
        </div>

        <div className={cx('role-card')}>
          <div className={cx('controls')}>
            <div className={cx('segmented')} role="group" aria-label="Direction">
              <button
                type="button"
                className={cx(direction === 'rising' && 'active')}
                aria-pressed={direction === 'rising'}
                onClick={() => setDirection('rising')}
              >
                Rising
              </button>
              <button
                type="button"
                className={cx(direction === 'falling' && 'active')}
                aria-pressed={direction === 'falling'}
                onClick={() => setDirection('falling')}
              >
                Falling
              </button>
            </div>

            <div className={cx('segmented')} role="group" aria-label="Measure">
              <button
                type="button"
                className={cx(measure === 'ice' && 'active')}
                aria-pressed={measure === 'ice'}
                onClick={() => setMeasure('ice')}
              >
                Ice time
              </button>
              <button
                type="button"
                className={cx(measure === 'powerPlay' && 'active')}
                aria-pressed={measure === 'powerPlay'}
                onClick={() => setMeasure('powerPlay')}
              >
                Power play
              </button>
            </div>

            <div className={cx('segmented')} role="group" aria-label="Position">
              {POSITION_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={cx(position === option && 'active')}
                  aria-pressed={position === option}
                  onClick={() => setPosition(option)}
                >
                  {option === 'all' ? 'All' : option}
                </button>
              ))}
            </div>

            <label className={cx('field')}>
              <span>Last</span>
              {/* Angular's `[selected]` on each option follows the page's own value, which only
                  this select changes. */}
              <select
                aria-label="Recent games"
                value={String(recentGames)}
                onChange={(event) => setRecentGames(Number(event.currentTarget.value))}
              >
                {RECENT_GAME_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {`${option} games`}
                  </option>
                ))}
              </select>
            </label>

            <label className={cx('field')}>
              <span>Min GP</span>
              <select
                aria-label="Minimum games"
                value={String(minGames)}
                onChange={(event) => setMinGames(Number(event.currentTarget.value))}
              >
                {MIN_GAME_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <input
              ref={searchField}
              className={cx('search')}
              type="search"
              placeholder="Search players"
              aria-label="Search players"
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
          </div>

          {/* An Angular resource is loading again while it reloads, as a query is fetching. */}
          {measured.isFetching ? (
            <LoadingIndicator />
          ) : measured.error ? (
            <ErrorState
              title="Role changes did not load"
              error={measured.error}
              onRetry={() => void measured.refetch()}
            />
          ) : rows.length === 0 ? (
            <p className={cx('empty')}>
              {`No skater's ${measure === 'ice' ? 'ice time' : 'power-play share'} ${
                direction === 'rising' ? 'rose' : 'fell'
              } enough over the last ${recentGames} games to show here.`}
            </p>
          ) : (
            <div className={cx('table-scroll')}>
              <table>
                <thead>
                  <tr>
                    <th className={cx('player-col')}>Player</th>
                    <th className={cx('num')}>GP</th>
                    <th className={cx('num', measure === 'ice' && 'sorted')}>Ice / game</th>
                    <th className={cx('num', measure === 'ice' && 'sorted')}>Change</th>
                    <th className={cx('num')}>PP / game</th>
                    <th className={cx('num', measure === 'powerPlay' && 'sorted')}>PP share</th>
                    <th className={cx('num', measure === 'powerPlay' && 'sorted')}>Change</th>
                    <th>Lineup</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const { player } = row;
                    const now = player.listedNow;
                    return (
                      <tr key={player.playerId}>
                        <td className={cx('player-col')}>
                          <div className={cx('player')}>
                            <TeamLogo team={player.teamAbbrev} />
                            <div>
                              <div className={cx('name')}>{player.name}</div>
                              <div className={cx('meta')}>
                                {`${player.teamAbbrev} · ${player.defence ? 'D' : 'F'} · vs ${
                                  player.baselineSource === 'LAST_SEASON' ? 'last season' : 'season'
                                }`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={cx('num')}>{player.recent.games}</td>
                        <td className={cx('num')}>
                          {player.baseline?.toiPerGame != null && (
                            <span className={cx('before')}>
                              {formatIce(player.baseline.toiPerGame)}{' '}
                              <Icon name="arrow-right" size={14} />
                            </span>
                          )}{' '}
                          {formatIce(player.recent.toiPerGame)}
                        </td>
                        <td
                          className={cx(
                            'num change',
                            (row.iceChange ?? 0) > 0 && 'up',
                            (row.iceChange ?? 0) < 0 && 'down',
                          )}
                        >
                          {formatIceChange(row.iceChange)}
                        </td>
                        <td className={cx('num')}>
                          {player.baseline?.ppToiPerGame != null && (
                            <span className={cx('before')}>
                              {formatIce(player.baseline.ppToiPerGame)}{' '}
                              <Icon name="arrow-right" size={14} />
                            </span>
                          )}{' '}
                          {formatIce(player.recent.ppToiPerGame)}
                        </td>
                        <td className={cx('num')}>
                          {player.baseline?.ppShare != null && (
                            <span className={cx('before')}>
                              {formatShare(player.baseline.ppShare)}{' '}
                              <Icon name="arrow-right" size={14} />
                            </span>
                          )}{' '}
                          {formatShare(player.recent.ppShare)}
                        </td>
                        <td
                          className={cx(
                            'num change',
                            (row.powerPlayShareChange ?? 0) > 0 && 'up',
                            (row.powerPlayShareChange ?? 0) < 0 && 'down',
                          )}
                        >
                          {formatShareChange(row.powerPlayShareChange)}
                        </td>
                        <td className={cx('lineup')}>
                          {row.lineMove || row.powerPlayMove ? (
                            <>
                              {row.lineMove && (
                                <span
                                  className={cx(
                                    'badge',
                                    row.listedHigher === true && 'up',
                                    row.listedHigher === false && 'down',
                                  )}
                                >
                                  {row.lineMove.from} <Icon name="arrow-right" size={14} />{' '}
                                  {row.lineMove.to}
                                </span>
                              )}
                              {row.powerPlayMove && (
                                <span
                                  className={cx(
                                    'badge',
                                    row.listedHigher === true && 'up',
                                    row.listedHigher === false && 'down',
                                  )}
                                >
                                  {row.powerPlayMove.from} <Icon name="arrow-right" size={14} />{' '}
                                  {row.powerPlayMove.to}
                                </span>
                              )}
                            </>
                          ) : now ? (
                            <span className={cx('listed')}>
                              {`${lineLabel(now) ?? (now.outOfLineup ? 'Out' : '')} ${
                                now.powerPlayUnit ? `PP${now.powerPlayUnit}` : ''
                              }`}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </app-role-changes>
  );
}
