import { skipToken, useQuery } from '@tanstack/react-query';
import { type ChangeEvent, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { Platform } from '../../../src/app/shared/platform-tabs/platform';
import {
  leagueProjectionFrom,
  scoreHeadingFor,
} from '../../../src/app/team-power-rankings/power-rankings-data';
import {
  boardIdOf,
  RANK_BY_KINDS,
  type RankBy,
  type RankByKind,
  rankByBoard,
} from '../../../src/app/team-power-rankings/rank-by';
import { environment } from '../../../src/environments/environment';
import { features } from '../../app-services';
import { leagueChoice } from '../../leagues/league-choice';
import { powerRankingsMessage, powerRankingsRetryable } from '../../leagues/power-rankings-error';
import { authGuard } from '../../session/guards';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon } from '../../shared/icon/icon';
import { LeagueProjectionTable } from '../../shared/league-projection-table/league-projection-table';
import { EspnLeagueSync, type EspnSyncResult } from '../../shared/league-sync/espn-league-sync';
import { AppLink } from '../../shared/link/app-link';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { Notice } from '../../shared/notice/notice';
import { PlatformTabs } from '../../shared/platform-tabs/platform-tabs';
import { useYahooLeaguePicker, YahooLeaguePickerProvider } from '../../shared/yahoo-league-picker';
import { YahooMark } from '../../shared/yahoo-mark/yahoo-mark';
import { useValue } from '../../store';
import type { Route } from './+types/team-power-rankings';
import {
  draftLeagueSummary,
  espnLeagueSummary,
  listAllProjections,
  restOfSeasonStatus,
  teamPowerRankingsKeys,
  yahooLeagueSummary,
} from './team-power-rankings-api';
import styles from './team-power-rankings.module.css';

const cx = moduleClasses(styles);

/** Angular's route guard for `/team-power-rankings`: signed in, before the page is drawn. */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

const PLATFORMS: readonly Platform[] = ['yahoo', 'espn'];

/** The ESPN league the card last read, and how many times it has read one. */
interface EspnLeague {
  readonly id: string;
  readonly name: string | null;
  /** Angular's page reads the league again on every read the card hands over, the same or not. */
  readonly read: number;
}

const draftOption = (id: string): string => `draft:${id}`;

/**
 * Team Power Rankings (`/team-power-rankings`): Angular's `TeamPowerRankingsComponent`, whose
 * comment says what the page is — a read of a league that exists somewhere else, a Yahoo league,
 * an ESPN league or a draft made here, ranked against a projection — and why nothing on it is
 * saved or confirmed. Its league picker is the page's own, as Angular's `providers` makes it.
 */
export default function TeamPowerRankings() {
  return (
    <app-team-power-rankings>
      <YahooLeaguePickerProvider>
        <PowerRankings />
      </YahooLeaguePickerProvider>
    </app-team-power-rankings>
  );
}

function PowerRankings() {
  const picker = useYahooLeaguePicker();
  const location = useLocation();
  const { settled: flagsSettled, flags } = useValue(features.snapshot);

  /** The `?draft=` the page was opened with, read once as Angular reads the route's snapshot. */
  const [arrivedOnDraft] = useState(() => new URLSearchParams(location.search).get('draft'));

  const sharedNotice = environment.sharedNoticeEnabled;
  /** Whether ESPN leagues are offered at all: where the league settings' import offers them. */
  const espnOffered = environment.espnLeaguesEnabled;

  // Angular's `ngOnInit`: a link naming a draft opens on it; otherwise an ESPN league last chosen
  // anywhere opens its own tab, where ESPN leagues are offered.
  const [remembered] = useState(() =>
    !arrivedOnDraft && espnOffered ? leagueChoice.on('ESPN') : null,
  );
  /** Which platform's league is on screen. Yahoo, where the user's drafts also sit, until ESPN is chosen. */
  const [platform, setPlatform] = useState<Platform | 'none'>(remembered ? 'espn' : 'yahoo');
  /** The ESPN league the card last read, which ESPN accepted with the cookies it was given. */
  const [espnLeague, setEspnLeague] = useState<EspnLeague | null>(
    remembered ? { id: remembered.leagueId, name: remembered.name, read: 0 } : null,
  );
  /** The draft being read, where the dropdown points at one of the user's own drafts. */
  const [draftId, setDraftId] = useState<string | null>(arrivedOnDraft);
  /**
   * The draft a link named, whose projection is still to be looked up before anything is read —
   * reading at once would read by the default and then again by the draft's own.
   */
  const [linkedDraft, setLinkedDraft] = useState<string | null>(arrivedOnDraft);
  /** What the reader picked under Rank by, if anything yet. */
  const [chosenRankBy, setChosenRankBy] = useState<RankBy | null>(null);
  /**
   * A kind the reader opened that holds nothing to rank by. Angular's comment says why the page
   * says so rather than the ranking. Cleared by any choice that does rank.
   */
  const [emptyKind, setEmptyKind] = useState<RankByKind | null>(null);

  const { start } = picker;
  useEffect(() => {
    start(!arrivedOnDraft);
  }, [start, arrivedOnDraft]);

  /** The Yahoo league being read: whichever one the dropdown points at, where it is not a draft. */
  const leagueKey = draftId ? null : picker.selectedKey;

  /** Whether this environment serves the AI projection, which is then what ranks by default. */
  const modelOffered = flags.aiProjection;

  /**
   * Angular's `RestOfSeasonService`: whether a season is under way for the model, asked only where
   * the AI projection is served, once for the app. A failed read stays failed, as it does there.
   */
  const season = useQuery({
    queryKey: teamPowerRankingsKeys.restOfSeason,
    queryFn: modelOffered ? restOfSeasonStatus : skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
    retryOnMount: false,
  });

  /**
   * Whether the BFF has said what it serves, and whether a season is under way for the model.
   * Angular's comment says why nothing is read and no dropdown shown until then.
   */
  const featuresSettled =
    flagsSettled && (!modelOffered || season.data !== undefined || !!season.error);

  /** Everything the user has: the boards a league is ranked against, and the drafts to rank. */
  const listed = useQuery({
    queryKey: teamPowerRankingsKeys.listed,
    queryFn: listAllProjections,
    gcTime: 0,
  });
  const listedRows: readonly ProjectionSummaryResponse[] = listed.data ?? [];
  const listedIn = listed.data !== undefined;

  /** The boards a league can be ranked against: everything the editor opens, drafts left out. */
  const boards = listedRows.filter((row) => row.kind !== 'draft');
  /** The user's finished drafts, each a league of its own to rank. */
  const drafts = listedRows.filter((row) => row.kind === 'draft' && row.draftStatus === 'finished');
  /** The user's own boards: made here, copied from a link, or uploaded from a spreadsheet. */
  const ownBoards = boards.filter((board) => !board.origin);
  /** Boards followed through a share link, whose numbers are their author's. */
  const followedBoards = boards.filter((board) => !!board.origin);
  const boardsFailed = !!listed.error;
  /**
   * Whether the list came back and holds no board of the user's own: the moment to say one can be
   * made. False while loading or failed, when nothing is known about what they have.
   */
  const ownBoardsEmpty = listedIn && !boardsFailed && ownBoards.length === 0;

  /**
   * What ranks by what a draft was played against, where that is still offered here: the preset
   * it was started from, or its board while the user still has it. Null where the choice stands.
   */
  function draftSourceRankBy(draft: ProjectionSummaryResponse): RankBy | null {
    const board = draft.sourceProjectionId;
    if (draft.preset === 'model' && modelOffered) {
      return 'model';
    } else if (draft.preset === 'last_season') {
      return 'last_season';
    } else if (board && boards.some((candidate) => candidate.id === board)) {
      return rankByBoard(board);
    }
    return null;
  }

  /** A choice that ranks the league, which also closes any empty kind that was open. */
  function rankByChoice(rankBy: RankBy): void {
    setChosenRankBy(rankBy);
    setEmptyKind(null);
  }

  // Angular's effect: once the list and the features are in, the draft a link named is ranked by
  // its own projection, and only then read. Run while rendering, as an effect there runs before
  // the template is checked, so nothing is drawn or read by the default first.
  if (linkedDraft && !listed.isFetching && featuresSettled) {
    const draft = drafts.find((candidate) => candidate.id === linkedDraft);
    const rankBy = draft ? draftSourceRankBy(draft) : null;
    if (rankBy) {
      rankByChoice(rankBy);
    }
    setLinkedDraft(null);
  }

  /** What the league is ranked against: the reader's pick, else the model where it is served. */
  const rankBy: RankBy = chosenRankBy ?? (modelOffered ? 'model' : 'last_season');

  function kindOf(choice: RankBy): RankByKind {
    const id = boardIdOf(choice);
    if (!id) {
      return 'slapstat';
    }
    return followedBoards.some((board) => board.id === id) ? 'following' : 'own';
  }

  /** Whose numbers are open: read off what ranks the league rather than remembered. */
  const rankByKind: RankByKind = emptyKind ?? kindOf(rankBy);

  /** How many the reader has of a kind, once the list is in. Null for ours, and while unknown. */
  function kindCount(kind: RankByKind): number | null {
    if (kind === 'slapstat' || !listedIn) {
      return null;
    }
    return kind === 'own' ? ownBoards.length : followedBoards.length;
  }

  /**
   * Once the season is under way the model ranks the games left, and the option says so: named
   * from the BFF's season status before the dropdown is shown, never from the rankings.
   */
  const restOfSeason = season.data?.available ?? false;

  /** What the rankings are read for: nothing until there is a league and the default is known. */
  const target = ((): {
    readonly kind: 'yahoo' | 'espn' | 'draft';
    readonly id: string;
    readonly read?: number;
  } | null => {
    if (linkedDraft || !featuresSettled) {
      return null;
    }
    if (platform === 'espn') {
      return espnLeague ? { kind: 'espn', id: espnLeague.id, read: espnLeague.read } : null;
    }
    if (draftId) {
      return { kind: 'draft', id: draftId };
    }
    return leagueKey ? { kind: 'yahoo', id: leagueKey } : null;
  })();

  const rankings = useQuery({
    queryKey: target
      ? teamPowerRankingsKeys.rankings(target.kind, target.id, rankBy, target.read)
      : ['team-power-rankings', 'none'],
    queryFn: target
      ? () => {
          switch (target.kind) {
            case 'espn':
              return espnLeagueSummary(target.id, rankBy);
            case 'draft':
              return draftLeagueSummary(target.id, rankBy);
            default:
              return yahooLeagueSummary(target.id, rankBy);
          }
        }
      : skipToken,
    gcTime: 0,
  });

  // An Angular resource is loading again while it reloads, as a query is fetching.
  const loadingRankings = rankings.isFetching;
  const rankingsData = rankings.data ?? null;
  const rankingsError = rankings.error;

  /** Whether there is anything to pick in the first dropdown: a Yahoo league or a draft. */
  const hasChoices = picker.leagues.length > 0 || drafts.length > 0;

  /** What the first dropdown points at: a Yahoo league's key, or a draft as `draft:<id>`. */
  const selectedValue = draftId ? draftOption(draftId) : (picker.selectedKey ?? '');

  /** Whether there are leagues or drafts to choose from and none chosen, which is worth saying. */
  const awaitingLeague =
    platform !== 'espn' && !picker.loadingLeagues && hasChoices && !leagueKey && !draftId;

  /** Whether there is something to rank, and so something to rank it by, and the default is known. */
  const offersRankBy =
    featuresSettled && (platform === 'espn' || !!picker.connected || drafts.length > 0);

  const leagueName = (() => {
    if (platform === 'espn') {
      return espnLeague ? (espnLeague.name ?? espnLeague.id) : '';
    }
    if (draftId) {
      return drafts.find((draft) => draft.id === draftId)?.name ?? '';
    }
    return picker.leagues.find((league) => league.leagueKey === leagueKey)?.name ?? '';
  })();

  // Angular's `leagueProjection` computed: worked out again only for a new answer, so the table is
  // handed the same data while the picker or the kinds change around it.
  const leagueProjection = useMemo(
    () => (rankingsData ? leagueProjectionFrom(rankingsData) : null),
    [rankingsData],
  );
  const scoringType = rankingsData?.scoringType === 'category' ? 'category' : 'points';
  const scoreHeading = rankingsData ? scoreHeadingFor(rankingsData) : 'Total Points';
  /** How many of the teams' players the chosen board has no line for. Only a board's gap counts. */
  const unprojectedPlayers =
    rankingsData?.source === 'projection' ? rankingsData.unprojectedPlayers : 0;
  /** A league nobody has drafted in yet has totals, but they are all nothing. */
  const notDrafted = !!rankingsData && rankingsData.picks === 0;
  /** What went wrong, in the reader's terms, and whether trying again could answer differently. */
  const rankingsMessage = rankingsError ? powerRankingsMessage(rankingsError, platform) : null;
  const rankingsRetryable = powerRankingsRetryable(rankingsError);

  /**
   * Reads what the first dropdown points at. A draft is ranked by the projection it was played
   * against, which the second dropdown then shows; a Yahoo league keeps whatever that one says.
   */
  function selectLeague(event: ChangeEvent<HTMLSelectElement>): void {
    const value = event.target.value;
    if (value.startsWith('draft:')) {
      const id = value.slice('draft:'.length);
      picker.setSelectedKey(null);
      picker.setError(null);
      setDraftId(id);
      const draft = drafts.find((candidate) => candidate.id === id);
      const choice = draft ? draftSourceRankBy(draft) : null;
      if (choice) {
        rankByChoice(choice);
      }
      return;
    }
    setDraftId(null);
    picker.select(event);
  }

  /**
   * Opens a kind. One with something in it ranks the league by its first board at once; ours go
   * back to the default; an empty kind only opens. Angular's comment says why.
   */
  function selectRankByKind(kind: RankByKind): void {
    if (kind === rankByKind) {
      return;
    }
    if (kind === 'slapstat') {
      rankByChoice(modelOffered ? 'model' : 'last_season');
      return;
    }
    const first = (kind === 'own' ? ownBoards : followedBoards)[0];
    if (first) {
      rankByChoice(rankByBoard(first.id));
    } else {
      setEmptyKind(kind);
    }
  }

  /** Reads the ESPN league the card has just checked with ESPN, again if it is the same one. */
  function rankEspnLeague(result: EspnSyncResult): void {
    setEspnLeague((last) => ({
      id: result.leagueId,
      name: result.leagueName ?? null,
      read: (last?.read ?? 0) + 1,
    }));
  }

  /** Ranks by what the second dropdown points at, re-reading the league on screen if there is one. */
  function selectRankBy(event: ChangeEvent<HTMLSelectElement>): void {
    rankByChoice(event.target.value as RankBy);
  }

  /** Angular's `@switch (picker.connected())`, beside the league dropdown. */
  function connectionStatus() {
    if (picker.connected === null) {
      return (
        <span className={cx('picker-status')}>
          <LoadingIndicator variant="inline" label="Checking" />
        </span>
      );
    }
    if (picker.connected === false) {
      return (
        <button
          type="button"
          className={cx('btn btn-secondary btn-sm')}
          disabled={picker.connecting}
          onClick={() => picker.connect()}
        >
          <YahooMark />
          {picker.connecting ? (
            <LoadingIndicator variant="inline" label="Connecting" />
          ) : (
            ' Connect Yahoo account '
          )}
        </button>
      );
    }
    if (picker.loadingLeagues) {
      return (
        <span className={cx('picker-status')}>
          <LoadingIndicator variant="inline" label="Loading your leagues" />
        </span>
      );
    }
    if (!hasChoices) {
      return <span className={cx('picker-status')}>No NHL leagues found.</span>;
    }
    return null;
  }

  /** Angular's `@switch (rankByKind())`: which of the open kind's projections ranks the league. */
  function rankByChoiceControl() {
    if (rankByKind === 'own') {
      if (ownBoards.length > 0) {
        return (
          <select
            className={cx('picker-select rank-by-select')}
            aria-label="Which of your projections to rank by"
            value={rankBy}
            onChange={selectRankBy}
          >
            {ownBoards.map((board) => (
              <option key={board.id} value={rankByBoard(board.id)}>
                {` ${board.name} `}
              </option>
            ))}
          </select>
        );
      }
      if (ownBoardsEmpty) {
        return (
          <p className={cx('kind-empty')}>
            {' No projections yet. '}
            <AppLink to="/projections/new">Create one</AppLink>{' '}
          </p>
        );
      }
      return (
        <span className={cx('picker-status')}>
          <LoadingIndicator variant="inline" label="Loading your projections" />
        </span>
      );
    }
    if (rankByKind === 'following') {
      if (followedBoards.length > 0) {
        return (
          <select
            className={cx('picker-select rank-by-select')}
            aria-label="Which followed projection to rank by"
            value={rankBy}
            onChange={selectRankBy}
          >
            {followedBoards.map((board) => (
              <option key={board.id} value={rankByBoard(board.id)}>
                {` ${board.name} `}
              </option>
            ))}
          </select>
        );
      }
      return <p className={cx('kind-empty')}>You&apos;re not following any projections yet.</p>;
    }
    return (
      <select
        className={cx('picker-select rank-by-select')}
        aria-label="Which of our projections to rank by"
        value={rankBy}
        onChange={selectRankBy}
      >
        {modelOffered && (
          <option value="model">
            {` ${restOfSeason ? 'AI Projection (Rest of Season)' : 'AI Projection'} `}
          </option>
        )}
        <option value="last_season"> Last Season </option>
      </select>
    );
  }

  /** What stands under the two cards: the league loading, failed, ranked, or still to pick. */
  function rankingsView() {
    if (loadingRankings) {
      return (
        <>
          {leagueName && <h2 className={cx('rankings-league')}>{leagueName}</h2>}
          <LoadingIndicator />
        </>
      );
    }
    if (rankingsError) {
      return (
        <ErrorState
          title="Couldn't read that league"
          message={rankingsMessage ?? ''}
          error={rankingsError}
          retryable={rankingsRetryable}
          onRetry={() => void rankings.refetch()}
        />
      );
    }
    if (rankingsData) {
      return (
        <>
          <h2 className={cx('rankings-league')}>{leagueName}</h2>
          {rankedLeague()}
        </>
      );
    }
    if (awaitingLeague) {
      return <p className={cx('rankings-note')}>Select a league to see its rankings.</p>;
    }
    return null;
  }

  /** A league read: not drafted yet, or its table, with what the board leaves out over it. */
  function rankedLeague() {
    if (notDrafted) {
      const notDraftedText = "This league hasn't drafted yet. Come back once the picks are in.";
      return sharedNotice ? (
        <Notice tone="error" variant="inline" role="alert">
          {` ${notDraftedText} `}
        </Notice>
      ) : (
        <p className={cx('rankings-error')} role="alert">
          <Icon name="alert-triangle" size={14} />
          {`${notDraftedText} `}
        </p>
      );
    }
    if (!leagueProjection) {
      return null;
    }
    return (
      <>
        {unprojectedPlayers > 0 && (
          <p className={cx('rankings-note rankings-gap')}>
            <Icon name="info" size={14} />
            {` ${unprojectedPlayers} ${
              unprojectedPlayers === 1
                ? "player on this league's teams isn't"
                : "players on this league's teams aren't"
            } on this projection and ${unprojectedPlayers === 1 ? 'counts' : 'count'} for nothing. `}
          </p>
        )}

        <LeagueProjectionTable
          data={leagueProjection}
          scoringType={scoringType}
          scoreHeading={scoreHeading}
        />
      </>
    );
  }

  return (
    <div className={cx('power-rankings')}>
      <div className={cx('rankings-head')}>
        <AppLink to="/draft" className={cx('back-link')}>
          <Icon name="arrow-left" size={14} />
          Back to drafts
        </AppLink>
        <h1>Team Power Rankings</h1>
      </div>

      {/* Two cards, one question each, in the order they are answered: which league, then what
          to rank it by. Angular's template says why the tabs sit in the league's card. */}
      <div className={cx('picker-card league-card')}>
        <div className={cx('picker-field league-field')}>
          <span className={cx('picker-label')} id="rankings-league-label">
            League
          </span>
          <div className={cx('league-controls')}>
            {espnOffered && (
              <PlatformTabs
                label="Fantasy platform to rank a league from"
                platforms={PLATFORMS}
                selected={platform}
                onSelectedChange={setPlatform}
              />
            )}
            {platform === 'espn' ? (
              <EspnLeagueSync
                purpose="rankings"
                embedded
                lastLeagueId={espnLeague?.id ?? null}
                onSynced={rankEspnLeague}
              />
            ) : (
              <>
                {/* The Yahoo leagues and the user's own finished drafts, in one list: both are a
                    league to rank. The drafts need no Yahoo account, so they are offered without
                    one. Angular's `[selected]` on each option follows `selectedValue`, which every
                    choice here sets. */}
                {hasChoices && (
                  <select
                    className={cx('picker-select league-select')}
                    aria-labelledby="rankings-league-label"
                    value={selectedValue}
                    onChange={selectLeague}
                  >
                    <option value="">Select a league…</option>
                    {picker.leagues.length > 0 && (
                      <optgroup label="Yahoo">
                        {picker.leagues.map((league) => (
                          <option key={league.leagueKey} value={league.leagueKey}>
                            {` ${league.name} `}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {drafts.length > 0 && (
                      <optgroup label="My Drafts">
                        {drafts.map((draft) => (
                          <option key={draft.id} value={draftOption(draft.id)}>
                            {` ${draft.name} `}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                )}

                {connectionStatus()}
              </>
            )}
          </div>
        </div>

        {platform !== 'espn' &&
          picker.error &&
          (sharedNotice ? (
            <Notice tone="error" variant="inline" role="alert">
              {picker.error}
            </Notice>
          ) : (
            <p className={cx('picker-error')} role="alert">
              <Icon name="alert-triangle" size={14} />
              {`${picker.error} `}
            </p>
          ))}
      </div>

      {offersRankBy && (
        <div className={cx('picker-card rank-by-card')}>
          {/* What the league is ranked against: one question, answered in two steps — whose
              numbers, then which of theirs. Angular's template says why it is laid out so. */}
          <div className={cx('picker-field rank-by-field')}>
            <span className={cx('picker-label')} id="rank-by-label">
              Rank by
            </span>
            <div className={cx('rank-by-controls')}>
              {/* Whose numbers first. Left out while the list failed, when "none" would be a
                  guess: ours are then the only ones offered. */}
              {!boardsFailed && (
                <div className={cx('segmented')} role="group" aria-labelledby="rank-by-label">
                  {RANK_BY_KINDS.map((option) => {
                    const count = kindCount(option.kind);
                    return (
                      <button
                        key={option.kind}
                        type="button"
                        className={cx('kind')}
                        aria-pressed={rankByKind === option.kind}
                        onClick={() => selectRankByKind(option.kind)}
                      >
                        <span className={cx('kind-name')}>{option.name}</span>
                        {count !== null && <span className={cx('kind-count')}>{count}</span>}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className={cx('rank-by-choice')}>{rankByChoiceControl()}</div>
            </div>
          </div>

          {boardsFailed && (
            <p className={cx('picker-status')} role="status">
              {" Couldn't load your projections. Reload the page to try again. "}
            </p>
          )}
        </div>
      )}

      {rankingsView()}
    </div>
  );
}
