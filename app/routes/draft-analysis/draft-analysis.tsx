import { skipToken, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { DraftAnalysisPick } from '../../../src/app/api/models/draft-analysis-pick';
import type { DraftAnalysisResponse } from '../../../src/app/api/models/draft-analysis-response';
import type { DraftAnalysisTeam } from '../../../src/app/api/models/draft-analysis-team';
import {
  filterPicks,
  GRADE_LABELS,
  type GradeFilter,
  gradeTone,
  pickLabel,
  type PickGrade,
  signedValue,
} from '../../../src/app/draft-analysis/draft-analysis-view';
import { powerRankingsMessage, powerRankingsRetryable } from '../../leagues/power-rankings-error';
import { authGuard, draftAnalysisEnabledGuard } from '../../session/guards';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon } from '../../shared/icon/icon';
import { AppLink } from '../../shared/link/app-link';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { useTableScroll } from '../../shared/table-scroll/table-scroll';
import { TeamLogo } from '../../shared/team-logo/team-logo';
import { YahooMark } from '../../shared/yahoo-mark/yahoo-mark';
import {
  useYahooLeaguePicker,
  type YahooLeaguePicker,
  YahooLeaguePickerProvider,
} from '../../shared/yahoo-league-picker';
import type { Route } from './+types/draft-analysis';
import { draftAnalysisKeys, yahooDraftAnalysis } from './draft-analysis-api';
import styles from './draft-analysis.module.css';

const cx = moduleClasses(styles);

/**
 * Angular's route guards for `/draft-analysis`, in its order (`authGuard`, then
 * `draftAnalysisEnabledGuard`), before the page is drawn (`session/guards.ts`).
 */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await authGuard(request);
  return draftAnalysisEnabledGuard();
}

/**
 * Draft Analysis (`/draft-analysis`): Angular's `DraftAnalysisComponent`, whose comment says what
 * the page is — a league's draft with every pick set against the AI projection — and what of it
 * Premium pays for. The league picker is the page's own, as Angular's `providers` made it.
 */
export default function DraftAnalysis() {
  return (
    <YahooLeaguePickerProvider>
      <DraftAnalysisPage />
    </YahooLeaguePickerProvider>
  );
}

/** Which branch of Angular's `@if … @else if` chain the page's body is on, tried in its order. */
type View = 'loading' | 'error' | 'analysis' | 'select-a-league' | 'nothing';

function viewOf(
  loading: boolean,
  error: unknown,
  analysis: DraftAnalysisResponse | null,
  awaitingLeague: boolean,
): View {
  if (loading) {
    return 'loading';
  }
  if (error) {
    return 'error';
  }
  if (analysis) {
    return 'analysis';
  }
  return awaitingLeague ? 'select-a-league' : 'nothing';
}

/** Angular's `@switch (picker.connected())` beside the league select. */
function PickerStatus({ picker }: { readonly picker: YahooLeaguePicker }) {
  if (picker.connected === null) {
    return (
      <span className={cx('picker-status')}>
        <LoadingIndicator variant="inline" label="Checking" />
      </span>
    );
  }
  if (!picker.connected) {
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
  return picker.leagues.length === 0 ? (
    <span className={cx('picker-status')}>No NHL leagues found.</span>
  ) : null;
}

function DraftAnalysisPage() {
  /** The league picker every screen shares, so choosing a league means the same thing here. */
  const picker = useYahooLeaguePicker();
  const { start } = picker;
  // Angular's `ngOnInit`.
  useEffect(() => start(), [start]);

  /** The team whose picks the list shows, or null for every team. */
  const [teamFilter, setTeamFilter] = useState<string | null>(null);
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('all');

  /** Angular's `analysisResource`: nothing until a league is picked, then that league's grades. */
  const leagueKey = picker.selectedKey;
  const analysisQuery = useQuery({
    queryKey: draftAnalysisKeys.yahoo(leagueKey),
    queryFn: leagueKey ? () => yahooDraftAnalysis(leagueKey) : skipToken,
    gcTime: 0,
  });

  // An Angular resource is loading again while it reloads, as a query is fetching.
  const loading = analysisQuery.isFetching;
  const error: unknown = analysisQuery.error;
  const analysis: DraftAnalysisResponse | null = error ? null : (analysisQuery.data ?? null);

  const errorMessage = error ? powerRankingsMessage(error) : null;
  const errorRetryable = powerRankingsRetryable(error);

  const leagueName = picker.leagues.find((league) => league.leagueKey === leagueKey)?.name ?? '';

  const teams: readonly DraftAnalysisTeam[] = analysis?.teams ?? [];
  const teamNames = new Map(teams.map((team) => [team.id, team.name] as const));
  const myTeamId = teams.find((team) => team.mine)?.id ?? null;

  /** Whether each pick's rank and grade came back, which is what Premium pays for. */
  const graded = !!analysis?.premium && !analysis?.auction;

  /** Whether to sell Premium here: wherever the grades did not come back. */
  const sellsPremium = !!analysis && !analysis?.premium;

  const notDrafted = !!analysis && analysis.picks.length === 0;

  const inProgress = analysis?.status === 'IN_PROGRESS';

  const picks: DraftAnalysisPick[] = filterPicks(analysis?.picks ?? [], teamFilter, gradeFilter);

  const teamName = (teamId: string): string => teamNames.get(teamId) ?? '';

  const gradeLabel = (grade: PickGrade | undefined): string => (grade ? GRADE_LABELS[grade] : '');

  /** Picking a league in the dropdown reads it; the filters start over for a new league. */
  const selectLeague = (event: { readonly target: EventTarget | null }) => {
    setTeamFilter(null);
    setGradeFilter('all');
    picker.select(event);
  };

  const view = viewOf(loading, error, analysis, picker.leagues.length > 0 && !leagueKey);

  // Angular's `appTableScroll`, on each table's wrapper while it is drawn.
  const [teamsScroller, setTeamsScroller] = useState<HTMLDivElement | null>(null);
  useTableScroll(teamsScroller, 'Teams');
  const [picksScroller, setPicksScroller] = useState<HTMLDivElement | null>(null);
  useTableScroll(picksScroller, 'Picks');

  return (
    <app-draft-analysis>
      <div className={cx('draft-analysis')}>
        <div className={cx('analysis-head')}>
          <AppLink to="/draft" className={cx('back-link')}>
            <Icon name="arrow-left" size={14} />
            Back to drafts
          </AppLink>
          <h1>Draft Analysis</h1>
          <p className={cx('analysis-lede')}>
            Every pick in your league&apos;s draft, graded by the AI projection.
          </p>
        </div>

        <div className={cx('league-picker')}>
          <div className={cx('picker-field')}>
            <span className={cx('picker-label')} id="analysis-league-label">
              League
            </span>
            {picker.leagues.length > 0 && (
              // Angular's `[selected]` on each option follows the picker's key, which only this
              // select and the picker change.
              <select
                className={cx('picker-select league-select')}
                aria-labelledby="analysis-league-label"
                value={leagueKey ?? ''}
                onChange={selectLeague}
              >
                <option value="">Select a league…</option>
                {picker.leagues.map((league) => (
                  <option key={league.leagueKey} value={league.leagueKey}>
                    {` ${league.name} `}
                  </option>
                ))}
              </select>
            )}

            <PickerStatus picker={picker} />
          </div>

          {picker.error && (
            <p className={cx('analysis-error picker-wide')} role="alert">
              <Icon name="alert-triangle" size={14} />
              {`${picker.error} `}
            </p>
          )}
        </div>

        {view === 'loading' && <LoadingIndicator />}
        {view === 'error' && (
          <ErrorState
            title="Couldn't read that draft"
            message={errorMessage ?? ''}
            error={error}
            retryable={errorRetryable}
            onRetry={() => void analysisQuery.refetch()}
          />
        )}
        {view === 'analysis' && analysis && (
          <>
            <h2 className={cx('analysis-league')}>{leagueName}</h2>
            <p className={cx('analysis-source')}>
              {analysis.preseason
                ? ' Graded against the preseason AI projection. '
                : " Graded against the current AI projection; the preseason one isn't stored. "}
            </p>

            {notDrafted ? (
              <p className={cx('analysis-error')} role="alert">
                <Icon name="alert-triangle" size={14} />
                {"This league hasn't drafted yet. Come back once the picks are in. "}
              </p>
            ) : (
              <>
                {inProgress && (
                  <p className={cx('analysis-note')}>
                    <Icon name="info" size={14} />
                    {'The draft is still running, so these are the picks so far. '}
                  </p>
                )}
                {analysis.auction && (
                  <p className={cx('analysis-note')}>
                    <Icon name="info" size={14} />
                    {
                      "This was an auction draft. Its order says nothing about value, so its picks aren't graded. "
                    }
                  </p>
                )}

                <section
                  className={cx('analysis-section')}
                  aria-labelledby="analysis-teams-heading"
                >
                  <h3 id="analysis-teams-heading">Teams</h3>
                  <div className={cx('table-wrapper')} ref={setTeamsScroller}>
                    <table className={cx('analysis-table teams-table')}>
                      <thead>
                        <tr>
                          <th scope="col" className={cx('num')}>
                            #
                          </th>
                          <th scope="col">Team</th>
                          <th scope="col">Grade</th>
                          <th scope="col" className={cx('num')}>
                            Good picks
                          </th>
                          <th scope="col" className={cx('num')}>
                            Reaches
                          </th>
                          <th scope="col" className={cx('num')}>
                            Value added
                          </th>
                          <th scope="col">
                            <span className={cx('visually-hidden')}>Picks</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {teams.map((team, index) => (
                          <tr
                            key={team.id}
                            className={
                              cx(team.mine && 'mine', teamFilter === team.id && 'selected') ||
                              undefined
                            }
                          >
                            <td className={cx('num')}>{index + 1}</td>
                            <th scope="row" className={cx('team-name')}>
                              {team.name}
                            </th>
                            <td>
                              {team.grade && (
                                <span className={cx('team-grade')} data-grade={team.grade}>
                                  {team.grade}
                                </span>
                              )}
                            </td>
                            <td className={cx('num')}>{team.goodPicks}</td>
                            <td className={cx('num')}>{team.badPicks}</td>
                            <td className={cx('num value')}>{signedValue(team.valueAdded)}</td>
                            <td>
                              <button
                                type="button"
                                className={cx('show-picks')}
                                onClick={() => setTeamFilter(team.id)}
                              >
                                {' Show picks '}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section
                  className={cx('analysis-section')}
                  aria-labelledby="analysis-picks-heading"
                >
                  <h3 id="analysis-picks-heading">Picks</h3>
                  <div className={cx('pick-filters')}>
                    <div className={cx('picker-field')}>
                      <label className={cx('picker-label')} htmlFor="analysis-team">
                        Team
                      </label>
                      {/* Angular's `[selected]` on each option follows the page's filter, which
                          this select and the team table's buttons change. */}
                      <select
                        id="analysis-team"
                        className={cx('picker-select team-select')}
                        value={teamFilter ?? ''}
                        onChange={(event) => setTeamFilter(event.currentTarget.value || null)}
                      >
                        <option value="">All teams</option>
                        {teams.map((team) => (
                          <option key={team.id} value={team.id}>
                            {` ${team.name}${team.mine ? ' (you)' : ''} `}
                          </option>
                        ))}
                      </select>
                    </div>
                    {graded && (
                      <div
                        className={cx('segmented grade-filter')}
                        role="group"
                        aria-label="Show picks"
                      >
                        <button
                          type="button"
                          aria-pressed={gradeFilter === 'all'}
                          onClick={() => setGradeFilter('all')}
                        >
                          {' All '}
                        </button>
                        <button
                          type="button"
                          aria-pressed={gradeFilter === 'good'}
                          onClick={() => setGradeFilter('good')}
                        >
                          {' Good picks '}
                        </button>
                        <button
                          type="button"
                          aria-pressed={gradeFilter === 'bad'}
                          onClick={() => setGradeFilter('bad')}
                        >
                          {' Reaches '}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className={cx('table-wrapper')} ref={setPicksScroller}>
                    <table className={cx('analysis-table picks-table')}>
                      <thead>
                        <tr>
                          <th scope="col">Pick</th>
                          <th scope="col">Team</th>
                          <th scope="col">Player</th>
                          {graded && (
                            <>
                              <th scope="col" className={cx('num')}>
                                AI rank
                              </th>
                              <th scope="col">Pos. rank</th>
                              <th scope="col">Grade</th>
                              <th scope="col" className={cx('num')}>
                                Value vs. slot
                              </th>
                              <th scope="col">Best available</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {picks.length === 0 ? (
                          <tr>
                            <td className={cx('analysis-empty')} colSpan={graded ? 8 : 3}>
                              {' No picks match these filters. '}
                            </td>
                          </tr>
                        ) : (
                          picks.map((pick) => (
                            <tr
                              key={pick.overall}
                              className={cx(pick.teamId === myTeamId && 'mine') || undefined}
                            >
                              <td className={cx('pick-number')}>
                                {` ${pickLabel(pick, teams.length)} `}
                                <span className={cx('pick-overall')}>#{pick.overall}</span>
                              </td>
                              <td className={cx('pick-team')}>{teamName(pick.teamId)}</td>
                              <th scope="row" className={cx('player-col')}>
                                <span className={cx('player-cell')}>
                                  <TeamLogo
                                    className={cx('player-logo')}
                                    team={pick.club}
                                    alt={pick.club ?? ''}
                                  />
                                  <span className={cx('player-identity')}>
                                    <span className={cx('player-name')}>
                                      {pick.name ?? 'Unknown player'}
                                    </span>
                                    <span className={cx('player-positions')}>
                                      {pick.positions.join(', ')}
                                    </span>
                                  </span>
                                </span>
                              </th>
                              {graded && (
                                <>
                                  <td className={cx('num')}>{pick.aiRank ?? ''}</td>
                                  <td className={cx('position-rank')}>{pick.positionRank ?? ''}</td>
                                  <td>
                                    {pick.grade && (
                                      <span
                                        className={cx('grade-badge')}
                                        data-tone={gradeTone(pick.grade)}
                                      >
                                        {gradeLabel(pick.grade)}
                                      </span>
                                    )}
                                  </td>
                                  <td className={cx('num value')}>
                                    {signedValue(pick.valueOverSlot)}
                                  </td>
                                  <td className={cx('best-available')}>
                                    {pick.bestAvailable && (
                                      <>
                                        {` ${pick.bestAvailable.name} `}
                                        <span className={cx('best-rank')}>
                                          {`#${pick.bestAvailable.aiRank}${
                                            pick.bestAvailable.positionRank
                                              ? ', ' + pick.bestAvailable.positionRank
                                              : ''
                                          }`}
                                        </span>
                                      </>
                                    )}
                                  </td>
                                </>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {sellsPremium && (
                    <p className={cx('analysis-locked')}>
                      <Icon name="lock" size={14} />
                      {' Premium grades every pick and shows the best player still on the board. '}
                      <AppLink to="/premium">See what&apos;s included</AppLink>
                    </p>
                  )}
                </section>
              </>
            )}
          </>
        )}
        {view === 'select-a-league' && (
          <p className={cx('analysis-note')}>Select a league to see its draft.</p>
        )}
      </div>
    </app-draft-analysis>
  );
}
