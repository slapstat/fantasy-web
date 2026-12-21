import { Fragment, type ReactNode } from 'react';
import type { RosterEntry } from '../../../src/app/player-scout/scout-page';
import { authGuard, playerScoutEnabledGuard } from '../../session/guards';
import { useBoundValue } from '../../shared/bound-value';
import { useBoundSelectValue } from '../../shared/bound-select-value';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon } from '../../shared/icon/icon';
import { LeagueField } from '../../shared/league-field/league-field';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { PositionChips } from '../../shared/position-chips/position-chips';
import { TeamLogo } from '../../shared/team-logo/team-logo';
import { Tooltip } from '../../shared/tooltip/tooltip';
import { YahooLeaguePickerProvider } from '../../shared/yahoo-league-picker';
import type { Route } from './+types/player-scout';
import { CompareMenu } from './compare-menu/compare-menu';
import { DropChip } from './drop-chip/drop-chip';
import { LensSwitch } from './lens-switch/lens-switch';
import styles from './player-scout.module.css';
import { RankFloor } from './rank-floor/rank-floor';
import { ScoutTable } from './scout-table/scout-table';
import { type PlayerScoutModel, usePlayerScout } from './use-player-scout';

const cx = moduleClasses(styles);

/**
 * Angular's route guards for `/player-scout`, in its order (`authGuard`, then
 * `playerScoutEnabledGuard`), before the page is drawn (`session/guards.ts`).
 */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await authGuard(request);
  return playerScoutEnabledGuard();
}

/**
 * Player Scout (`/player-scout`): Angular's `PlayerScoutComponent`, whose comment says what the
 * page is for. The page has a Yahoo league picker of its own, as Angular's `providers` give it.
 */
export default function PlayerScout() {
  return (
    <YahooLeaguePickerProvider>
      <PlayerScoutPage />
    </YahooLeaguePickerProvider>
  );
}

function PlayerScoutPage() {
  return <PlayerScoutView page={usePlayerScout()} />;
}

/**
 * Which rows, asked as two questions, a line each: Angular's toolbar, under `@if (league())`. A
 * component of its own so that its fields' bound values start again with it, as Angular's are
 * written afresh each time the block is drawn.
 */
function Toolbar({ page }: { readonly page: PlayerScoutModel }) {
  const searchField = useBoundValue<HTMLInputElement>(page.search);
  // Angular writes each select's `[value]` as the toolbar is drawn, before the options its `@for`
  // and `@if` draw are in, and again only when the value changes. The pool's statuses and the
  // clubs' "All clubs" are written in the template, so a status is shown at once; a team or a
  // club matches nothing yet (the list is read again with the league that brought the toolbar
  // back), and the select falls back to its first option once they arrive: `useBoundValue`,
  // which writes as the field is drawn. The roles are all drawn by a `@for` from a constant,
  // in the same pass: `useBoundSelectValue`, which writes only a change.
  const poolSelect = useBoundValue<HTMLSelectElement>(page.pool);
  const clubSelect = useBoundValue<HTMLSelectElement>(page.nhlTeam ?? '');
  const roleSelect = useBoundSelectValue(page.lineupRole ?? '');
  return (
    <div className={cx('toolbar')}>
      <div className={cx('toolbar-row toolbar-row--whose')}>
        <label className={cx('search')}>
          <Icon name="search" size={16} />
          <input
            ref={searchField}
            className={cx('search-input')}
            type="search"
            placeholder="Search players"
            aria-label="Search players"
            onChange={page.onSearch}
          />
        </label>
        <label className={cx('field field--pool')}>
          <span className={cx('field-label')}>Show</span>
          <select ref={poolSelect} aria-label="Whose players to show" onChange={page.onPool}>
            <optgroup label="By status">
              <option value="available">Available players</option>
              <option value="fa">Free agents only</option>
              <option value="waivers">On waivers only</option>
              <option value="taken">Taken players</option>
              <option value="all">All players</option>
            </optgroup>
            {page.leagueTeams.length > 0 && (
              <optgroup label="By team">
                {page.leagueTeams.map((team) => (
                  <option key={team.pool} value={team.pool}>
                    {team.mine ? 'My team: ' + team.name : team.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <label className={cx('tick', page.poolShowsMine && 'tick--moot')}>
          <input
            type="checkbox"
            checked={page.showMine || page.poolShowsMine}
            disabled={page.poolShowsMine || page.teamStatus !== 'ready'}
            onChange={page.toggleShowMine}
          />
          Show my team
        </label>
      </div>
      <div className={cx('toolbar-row toolbar-row--which')}>
        <div className={cx('segments')} role="group" aria-label="Positions to show">
          <button
            type="button"
            className={cx('pill segment', page.positions.size === 0 && 'pill--active')}
            aria-pressed={page.positions.size === 0}
            onClick={page.clearPositions}
          >
            All
          </button>
          <button
            type="button"
            className={cx('pill segment', page.allSkaters && 'pill--active')}
            aria-pressed={page.allSkaters}
            onClick={page.toggleAllSkaters}
          >
            <span className={cx('pill-wide')}>All skaters</span>
            <span className={cx('pill-narrow')} aria-hidden="true">
              Skaters
            </span>
          </button>
          {page.positionOptions.map((option, index) => (
            <Fragment key={option}>
              {(index === 0 || option === 'G') && (
                <span className={cx('segment-rule')} aria-hidden="true"></span>
              )}
              <button
                type="button"
                className={cx('pill segment', page.positions.has(option) && 'pill--active')}
                aria-pressed={page.positions.has(option)}
                onClick={() => page.togglePosition(option)}
              >
                {option}
              </button>
            </Fragment>
          ))}
        </div>
        <label className={cx('field')}>
          <span className={cx('field-label')}>Club</span>
          <select ref={clubSelect} aria-label="NHL club" onChange={page.onNhlTeam}>
            <option value="">All clubs</option>
            {page.nhlTeams.map((club) => (
              <option key={club} value={club}>
                {club}
              </option>
            ))}
          </select>
        </label>
        <label className={cx('field')}>
          <span className={cx('field-label')}>Lineup</span>
          <Tooltip
            text={
              page.lineupSeenOn
                ? 'Daily Faceoff lineups, read ' + page.lineupSeenOn
                : 'No lineup page could be read today'
            }
          >
            <select
              ref={roleSelect}
              aria-label="Lineup role"
              disabled={!page.lineupSeenOn}
              onChange={page.onLineupRole}
            >
              <option value="">Any role</option>
              {page.lineupRoleGroups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.roles.map((option) => (
                    <option key={option.role} value={option.role}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Tooltip>
        </label>
      </div>
    </div>
  );
}

/** Angular's `#identity` template: a roster player's crest, name, positions and tag. */
function Identity({ entry }: { readonly entry: RosterEntry }) {
  let tag: ReactNode = null;
  if (entry.player.reserve) {
    tag = <span className={cx('drop-tag drop-tag--out')}>{entry.player.slot ?? 'IR'}</span>;
  } else if (entry.streamer) {
    tag = <span className={cx('drop-tag drop-tag--streamer')}>Streamer</span>;
  } else if (entry.player.out) {
    tag = (
      <span className={cx('drop-tag drop-tag--out')}>{entry.player.injuryStatus ?? 'Out'}</span>
    );
  }
  return (
    <>
      <TeamLogo
        className={cx('drop-logo')}
        team={entry.player.teamAbbrev}
        alt={entry.player.teamAbbrev ?? ''}
      />
      <span className={cx('drop-identity')}>
        <span className={cx('drop-name')}>{entry.player.name}</span>
        <PositionChips positions={entry.player.positions} />
        {tag}
      </span>
    </>
  );
}

/** Angular's `#figures` template: a roster player's score, change, starts, cost and streamer mark. */
function Figures({
  page,
  entry,
}: {
  readonly page: PlayerScoutModel;
  readonly entry: RosterEntry;
}) {
  return (
    <>
      <td className={cx('num drop-score roster-col--wide')}>{page.formatScore(entry.score)}</td>
      {page.compare && (
        <td
          className={cx(
            'num drop-delta roster-col--wide',
            (entry.delta ?? 0) > 0 && 'drop-delta--up',
            (entry.delta ?? 0) < 0 && 'drop-delta--down',
          )}
        >
          {page.formatDelta(entry.delta)}
        </td>
      )}
      {page.slotsKnown && (
        <>
          <td className={cx('num')}>{page.starts(entry)}</td>
          <td className={cx('num drop-score')}>
            {entry.value &&
              (entry.score !== null || entry.streamer) &&
              !entry.player.reserve &&
              (entry.weighed ? (
                page.dropCost(entry)
              ) : (
                <span className={cx('drop-unknown')}>?</span>
              ))}
          </td>
          <td className={cx('streamer-col')}>
            {/* Nobody is a streamer until the reader marks him: the page cannot tell one. */}
            {!entry.player.reserve && (
              <input
                type="checkbox"
                className={cx('streamer-mark')}
                checked={entry.streamer}
                aria-label={'Hold ' + entry.player.name + ' as a streamer'}
                onChange={() => page.toggleStreamer(entry.player.playerId)}
              />
            )}
          </td>
        </>
      )}
    </>
  );
}

/** Angular's `@switch (teamStatus())` on the room line. */
function RoomText({ page }: { readonly page: PlayerScoutModel }) {
  switch (page.teamStatus) {
    case 'loading':
      return (
        <p className={cx('room-note')}>
          <LoadingIndicator variant="inline" label="Loading your team" />
        </p>
      );
    case 'error':
      return (
        <p className={cx('room-note')}>
          Couldn&apos;t load your team in this league, so no drops are suggested.
          <button type="button" className="btn btn-secondary btn-sm" onClick={page.retryTeam}>
            Try again
          </button>
        </p>
      );
    case 'not-found':
      return (
        <p className={cx('room-note')}>
          You have no team in this league, so no drops are suggested.
        </p>
      );
    case 'ready':
      if (!page.fullRoster) {
        return page.room.openSpots > 0 ? (
          <ul className={cx('room-list')}>
            <li className={cx('room')}>
              <Icon name="check-circle" size={14} />
              <span>
                {page.openSpotsText(page.room.openSpots)}: pick up without dropping anyone.
              </span>
            </li>
          </ul>
        ) : null;
      }
      return (
        <div className={cx('room floor')}>
          <Icon name="user-minus" size={14} />
          <div className={cx('floor-body')}>
            <span className={cx('floor-lead')}>
              {page.dropCandidates.length > 0
                ? 'Pick a drop to price each pickup'
                : `No drop to suggest: none of your ${page.shown} has a projection.`}
            </span>
            {page.dropCandidates.length > 0 && (
              // The drop as a choice of a few, the cheapest first, and the whole roster behind
              // Show all: Angular's comment says why none is chosen until the reader presses one.
              <div className={cx('drop-chips')} role="radiogroup" aria-label="The player to drop">
                {page.dropChips.map((chip) => (
                  <button
                    key={chip.player.playerId}
                    type="button"
                    className={cx('pill pill--drop', chip === page.drop && 'pill--active')}
                    role="radio"
                    aria-checked={chip === page.drop}
                    aria-label={page.dropChipLabel(chip)}
                    onClick={() => page.pickDrop(chip.player.playerId)}
                  >
                    <span className={cx('pill-name')}>{chip.player.name}</span>
                    <PositionChips positions={chip.player.positions} />
                    {chip.streamer ? (
                      <span className={cx('drop-tag drop-tag--streamer')}>Streamer</span>
                    ) : (
                      chip.player.out && (
                        <span className={cx('drop-tag drop-tag--out')}>
                          {chip.player.injuryStatus ?? 'Out'}
                        </span>
                      )
                    )}
                    <span className={cx('pill-cost')}>costs {page.dropCost(chip)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      );
  }
}

/**
 * What a pickup costs, in one line above the list, with the roster folded under it: Angular's
 * room box, whose comment says why a full roster asks which player goes.
 */
function RoomBox({
  page,
  holdRoomBox,
}: {
  readonly page: PlayerScoutModel;
  /** Kept apart from `page`, so React's compiler reads only this as a ref. */
  readonly holdRoomBox: PlayerScoutModel['holdRoomBox'];
}) {
  const ready = page.teamStatus === 'ready';
  return (
    <section ref={holdRoomBox} className={cx('room-box')} aria-label="Room for a pickup">
      <div className={cx('room-line')}>
        <div className={cx('room-text')}>
          <RoomText page={page} />
        </div>
        {ready && (
          <button
            type="button"
            className={cx('roster-toggle')}
            aria-controls="scout-roster"
            aria-expanded={page.rosterOpen}
            onClick={page.toggleRoster}
          >
            {page.rosterOpen ? 'Hide roster' : `Show all (${page.roster.length})`}
            <Icon className={cx('chevron')} name="chevron-down" size={14} />
          </button>
        )}
      </div>

      {ready && page.rosterOpen && (
        <div id="scout-roster" className={cx('roster')}>
          {page.rosterUnweighed && (
            <p className={cx('roster-caption')}>A ? is a club whose nights the schedule lacks.</p>
          )}
          {page.roster.length === 0 ? (
            <p className={cx('room-note')}>None of your {page.shown} is on the roster.</p>
          ) : (
            <>
              <div className={cx('table-scroll')}>
                <table className={cx('roster-table')}>
                  <thead>
                    <tr>
                      <th scope="col">Player</th>
                      <Tooltip text={page.scoreTip}>
                        <th scope="col" className={cx('num roster-col--wide')}>
                          {page.scoreHeading}
                        </th>
                      </Tooltip>
                      {page.compare && (
                        <th scope="col" className={cx('num roster-col--wide')}>
                          Change
                        </th>
                      )}
                      {page.slotsKnown && (
                        <>
                          <Tooltip text="Number of games the player is projected to start in your optimized roster / Total games remaining.">
                            <th scope="col" className={cx('num')}>
                              Starts/Games left
                            </th>
                          </Tooltip>
                          <Tooltip text={page.dropCostTip}>
                            <th scope="col" className={cx('num')}>
                              Cost to drop
                            </th>
                          </Tooltip>
                          <Tooltip text="Held for a few games: counted as a streaming spot">
                            <th scope="col" className={cx('streamer-col')}>
                              Streamer
                            </th>
                          </Tooltip>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {page.rosterRows.map((entry) => (
                      <tr
                        key={entry.player.playerId}
                        className={cx(entry === page.drop && 'roster-row--drop')}
                      >
                        <td>
                          {/* With a full roster, any player who holds a spot can be the drop. */}
                          {page.fullRoster && page.dropCandidates.length > 0 ? (
                            <label className={cx('drop-player drop-pick')}>
                              <input
                                type="radio"
                                name="scout-drop"
                                checked={entry === page.drop}
                                disabled={!page.canDrop(entry)}
                                onChange={() => page.pickDrop(entry.player.playerId)}
                              />
                              <Identity entry={entry} />
                            </label>
                          ) : (
                            <span className={cx('drop-player')}>
                              <Identity entry={entry} />
                            </span>
                          )}
                        </td>
                        <Figures page={page} entry={entry} />
                      </tr>
                    ))}
                    {page.rosterAll && page.rosterReserve.length > 0 && (
                      <>
                        <tr className={cx('roster-divider')}>
                          <td colSpan={6}>On IR, no spot to free</td>
                        </tr>
                        {page.rosterReserve.map((entry) => (
                          <tr key={entry.player.playerId}>
                            <td>
                              <span className={cx('drop-player')}>
                                <Identity entry={entry} />
                              </span>
                            </td>
                            <Figures page={page} entry={entry} />
                          </tr>
                        ))}
                      </>
                    )}
                  </tbody>
                </table>
              </div>
              {page.rosterFoldable && (
                <button type="button" className={cx('roster-more')} onClick={page.toggleRosterAll}>
                  {page.rosterAll ? 'Show fewer' : `Show all (${page.roster.length})`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * The comparison on the table's top line, the list's state under it, and the table with its
 * pages: Angular's `.list`, whose comments say why the line stays through a reload and is held to
 * the top of the window while a drop is picked.
 */
function List({ page }: { readonly page: PlayerScoutModel }) {
  const shown = !page.failure && !page.loading && !page.outOfSeason;
  let state: ReactNode;
  if (page.failure) {
    state = (
      <div className={cx('list-state')}>
        <ErrorState title="Couldn't load the players" error={page.failure} onRetry={page.retry} />
      </div>
    );
  } else if (page.loading) {
    state = (
      <div className={cx('list-state')}>
        <LoadingIndicator />
      </div>
    );
  } else if (page.outOfSeason) {
    state = <p className={cx('empty')}>The season hasn&apos;t started yet.</p>;
  } else if (page.noPlayers) {
    state = <p className={cx('empty')}>No player in this league has a projection.</p>;
  } else if (page.filtered.length === 0) {
    state = <p className={cx('empty')}>{page.emptyText}</p>;
  } else {
    state = (
      <>
        <ScoutTable
          rows={page.visible}
          listed={page.columnScope}
          scoringType={page.scoringType}
          categories={page.categories}
          compare={page.compare}
          lens={page.lens}
          sinceLabel={page.sinceLabel}
          showOwner={page.pool === 'all' || page.pool === 'taken' || page.showMine}
          gains={page.gains}
          theirGains={page.theirGains}
          trading={page.tradesOffered}
          dropName={page.dropSurname}
          dropScore={page.drop?.score ?? null}
          streaming={page.streaming}
          adjusted={page.positionAdjusted}
          sort={page.sort}
          onSortBy={page.sortBy}
        />
        <div className={cx('list-foot')}>
          <span className={cx('list-count')} aria-live="polite">
            {page.rangeText}
            {page.orderText && <span className={cx('list-order')}>{page.orderText}</span>}
          </span>
          {page.pageCount > 1 && (
            <nav className={cx('pager')} aria-label="Pages of players">
              <Tooltip text="Previous page">
                <button
                  type="button"
                  className={cx('btn btn-secondary btn-sm pager-button')}
                  aria-label="Previous page"
                  disabled={page.currentPage === 0}
                  onClick={() => page.goToPage(page.currentPage - 1)}
                >
                  <Icon name="arrow-left" size={16} />
                </button>
              </Tooltip>
              <span className={cx('pager-label')}>
                Page {page.currentPage + 1} of {page.pageCount}
              </span>
              <Tooltip text="Next page">
                <button
                  type="button"
                  className={cx('btn btn-secondary btn-sm pager-button')}
                  aria-label="Next page"
                  disabled={page.currentPage === page.pageCount - 1}
                  onClick={() => page.goToPage(page.currentPage + 1)}
                >
                  <Icon name="arrow-right" size={16} />
                </button>
              </Tooltip>
            </nav>
          )}
        </div>
      </>
    );
  }
  const picked = page.drop;
  return (
    <div className={cx('list')}>
      <div className={cx('compare-line', picked !== null && 'compare-line--held')}>
        <CompareMenu
          on={page.compare}
          since={page.since}
          today={page.today}
          earliestKept={page.earliestKept}
          onSinceChange={page.pickSince}
          onCleared={page.clearCompare}
        />
        {page.compare && (
          <>
            {/* What every heading sorts by: the figure, or its change since the day. */}
            <LensSwitch lens={page.lens} sinceLabel={page.sinceLabel} onPicked={page.pickLens} />
            <div className={cx('movers')} role="group" aria-label="Which way the projection moved">
              <button
                type="button"
                className={cx('mover mover--risers', page.movers === 'risers' && 'mover--on')}
                aria-pressed={page.movers === 'risers'}
                onClick={() => page.toggleMovers('risers')}
              >
                <Icon name="arrow-up" size={14} />
                Risers
              </button>
              <button
                type="button"
                className={cx('mover mover--fallers', page.movers === 'fallers' && 'mover--on')}
                aria-pressed={page.movers === 'fallers'}
                onClick={() => page.toggleMovers('fallers')}
              >
                <Icon name="arrow-down" size={14} />
                Fallers
              </button>
            </div>
            {/* How deep the list counts: Angular's comment says why it sits with the change. */}
            <RankFloor
              floor={page.rankFloor}
              depth={page.rosteredDepth}
              ranked={page.rankedCount}
              onPicked={page.setRankFloor}
              onCleared={page.clearRankFloor}
            />
          </>
        )}
        {/* The drop picked: whom the lineup column is set against, and a way out. */}
        {picked && (
          <DropChip
            name={picked.player.name}
            trading={page.tradesOffered}
            onPickAnother={page.changeDrop}
            onCleared={page.clearDrop}
          />
        )}
        {shown && page.filtered.length > 0 && (
          <span className={cx('list-total')} aria-live="polite">
            {/* One text node with Angular's edge spaces: the parity screenshots caught it otherwise. */}
            {` ${page.filtered.length} ${page.filtered.length === 1 ? 'player' : 'players'} `}
          </span>
        )}
        {/* Offered only where the BFF's playerScoutPositionAdjusted says so. */}
        {page.positionAdjustedOffered && (
          <Tooltip text="Value over the best unstarted player at his position">
            <button
              type="button"
              className={cx('pill adjust-toggle', page.positionAdjusted && 'pill--active')}
              aria-pressed={page.positionAdjusted}
              onClick={page.togglePositionAdjusted}
            >
              Position-adjusted
            </button>
          </Tooltip>
        )}
        {page.compare && page.sinceCaption && (
          <p className={cx('caption')} aria-live="polite">
            {page.sinceCaption}
          </p>
        )}
      </div>
      {state}
    </div>
  );
}

/** The page as Angular's template draws it, from the state `usePlayerScout` keeps. */
export function PlayerScoutView({ page }: { readonly page: PlayerScoutModel }) {
  return (
    <app-player-scout>
      <div className={cx('player-scout')}>
        <header className={cx('hero')}>
          <h1>Player Scout</h1>
          <p className={cx('lede')}>
            Every player in your league, projected for the rest of the season.
          </p>
        </header>

        <section className={cx('card')} aria-labelledby="scout-list-title">
          <div className={cx('card-head')}>
            <h2 id="scout-list-title" className={cx('card-title')}>
              <Icon name="user-plus" />
              Players
            </h2>
            {/* The league on the title line, set once and remembered. */}
            <LeagueField
              className={cx('league')}
              layout="inline"
              platform={page.platform}
              onPlatformChange={page.setPlatform}
              espnLeague={page.espnLeague}
              onEspnLeagueChange={page.setEspnLeague}
            />
          </div>

          {page.league && <Toolbar page={page} />}

          {!page.league ? (
            <p className={cx('prompt')}>Select a league above to scout its players.</p>
          ) : (
            <>
              {page.listReady && <RoomBox page={page} holdRoomBox={page.holdRoomBox} />}
              <List page={page} />
            </>
          )}
        </section>
      </div>
    </app-player-scout>
  );
}
