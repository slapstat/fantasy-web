import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { PlannerMyTeamResponse } from '../../../src/app/api/models/planner-my-team-response';
import type { PlannerWeeksResponse } from '../../../src/app/api/models/planner-weeks-response';
import type { ScheduleStrengthResponse } from '../../../src/app/api/models/schedule-strength-response';
import type { LeaguePlatform } from '../../../src/app/services/league-choice';
import { type FreeAgentWeek, toWeek } from '../../../src/app/services/streamer-planner-free-agents';
import type { Stretch } from '../../../src/app/streamer-planner/planner-schedule';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';
import { espnLeagueSettings, yahooLeagueSettings } from '../../leagues/league-api';

/**
 * The calls Angular's Streamer Planner makes, over the typed client: its own `Api.invoke`s, and
 * `StreamerPlannerFreeAgentsService`'s two, shaped by the same framework-free mapping
 * (`streamer-planner-free-agents.ts`). None takes an abort signal: Angular's are promises turned
 * into observables, so a request the page has moved on from still runs to its end, and only its
 * answer is dropped, as a query's for a key nobody reads any more is.
 */

/** The league a read is about, by what tells one from another: its platform and id. */
export interface PlannerLeague {
  readonly platform: LeaguePlatform;
  readonly leagueId: string;
}

/** TanStack Query's keys for what the page reads. */
export const plannerKeys = {
  weeks: ['streamer-planner', 'weeks'] as const,
  /** The club schedules over a stretch: the page's nights, or the days before them. */
  teams: (stretch: Stretch | undefined) =>
    ['streamer-planner', 'teams', stretch?.start ?? null, stretch?.end ?? null] as const,
  /** No league is a key of its own, which nothing is fetched under. */
  settings: (league: PlannerLeague | null) =>
    ['streamer-planner', 'settings', league?.platform ?? null, league?.leagueId ?? null] as const,
  /**
   * A league's free agents over a stretch, or, with no league and a threshold, the admins' demo
   * pool. Neither is a key nothing is fetched under.
   */
  freeAgents: (
    league: PlannerLeague | null,
    maxRostered: number | null,
    stretch: Stretch | undefined,
  ) =>
    [
      'streamer-planner',
      'free-agents',
      league?.platform ?? null,
      league?.leagueId ?? null,
      maxRostered,
      stretch?.start ?? null,
      stretch?.end ?? null,
    ] as const,
  myTeam: (league: PlannerLeague | null, stretch: Stretch | undefined) =>
    [
      'streamer-planner',
      'my-team',
      league?.platform ?? null,
      league?.leagueId ?? null,
      stretch?.start ?? null,
      stretch?.end ?? null,
    ] as const,
};

/** The season's fantasy weeks, which the nights are picked from. */
export async function plannerWeeks(): Promise<PlannerWeeksResponse> {
  return unwrap(api.GET('/api/v1/streamer-planner/weeks'));
}

/** Every club's schedule over the nights, rated. */
export async function plannerTeams(stretch: Stretch): Promise<ScheduleStrengthResponse> {
  return unwrap(
    api.GET('/api/v1/streamer-planner/teams', {
      params: { query: { start: stretch.start, end: stretch.end } },
    }),
  );
}

/** The league's own scoring, size and roster, from whichever platform it is on. */
export async function plannerLeagueSettings(
  league: PlannerLeague,
): Promise<LeagueProjectionSettingsResponse> {
  return league.platform === 'YAHOO'
    ? yahooLeagueSettings(league.leagueId)
    : espnLeagueSettings(league.leagueId);
}

/** The league's available players over the nights, each shaped as a projection. */
export async function plannerFreeAgents(
  league: PlannerLeague,
  stretch: Stretch,
): Promise<FreeAgentWeek> {
  return toWeek(
    await unwrap(
      api.GET('/api/v1/streamer-planner/free-agents', {
        params: {
          query: {
            platform: league.platform,
            leagueId: league.leagueId,
            start: stretch.start,
            end: stretch.end,
          },
        },
      }),
    ),
  );
}

/**
 * The admins' demo: no league, every player Yahoo rosters in at most `maxPercentRostered` of its
 * leagues standing in for a league's free agents.
 */
export async function plannerPoolFreeAgents(
  stretch: Stretch,
  maxPercentRostered: number,
): Promise<FreeAgentWeek> {
  return toWeek(
    await unwrap(
      api.GET('/api/v1/admin/streamer-planner/free-agents', {
        params: { query: { start: stretch.start, end: stretch.end, maxPercentRostered } },
      }),
    ),
  );
}

/** The user's own team in the league, with each player's line over the nights. */
export async function plannerMyTeam(
  league: PlannerLeague,
  stretch: Stretch,
): Promise<PlannerMyTeamResponse> {
  return unwrap(
    api.GET('/api/v1/streamer-planner/my-team', {
      params: {
        query: {
          platform: league.platform,
          leagueId: league.leagueId,
          start: stretch.start,
          end: stretch.end,
        },
      },
    }),
  );
}
