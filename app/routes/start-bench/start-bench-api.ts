import type { PlannerMyTeamResponse } from '../../../src/app/api/models/planner-my-team-response';
import type { ScheduleStrengthResponse } from '../../../src/app/api/models/schedule-strength-response';
import type { ScoutMyTeamResponse } from '../../../src/app/api/models/scout-my-team-response';
import type { LeaguePlatform } from '../../leagues/league-choice';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';

/**
 * The calls Angular's Start/Bench page makes through the generated client itself (it has no
 * service), over the typed client, each taking the parameters Angular's generated function takes
 * and sending them in its order. As Angular's `Api.invoke` they are promises nobody aborts, so a
 * day the reader stepped past runs to its end.
 */

/** A league as the page asks about it: its platform and its id there. */
export interface StartBenchLeague {
  readonly platform: LeaguePlatform;
  readonly leagueId: string;
}

/**
 * TanStack Query's keys for what the page reads. A read the page is not making (no league yet)
 * has a key of its own, so it is asked afresh once it is made, as a resource that went idle is.
 */
export const startBenchKeys = {
  myTeam: (league: StartBenchLeague | null, date: string) =>
    ['start-bench', 'my-team', league?.platform ?? null, league?.leagueId ?? null, date] as const,
  settings: (league: StartBenchLeague | null) =>
    ['start-bench', 'settings', league?.platform ?? null, league?.leagueId ?? null] as const,
  restOfSeason: (league: StartBenchLeague | null) =>
    ['start-bench', 'rest-of-season', league?.platform ?? null, league?.leagueId ?? null] as const,
  /** Angular's schedule asks by the day alone: another league on the same day reads nothing new. */
  schedule: (day: string | null) => ['start-bench', 'schedule', day] as const,
};

/** The user's lineup in the league as the platform has it set for `date`, with the model's lines. */
export async function startBenchMyTeam(params: {
  readonly platform: LeaguePlatform;
  readonly leagueId: string;
  readonly date: string;
}): Promise<PlannerMyTeamResponse> {
  const { platform, leagueId, date } = params;
  return unwrap(
    api.GET('/api/v1/start-bench/my-team', { params: { query: { platform, leagueId, date } } }),
  );
}

/** The user's roster in the league with the model's rest of the season. */
export async function startBenchRestOfSeason(
  params: StartBenchLeague,
): Promise<ScoutMyTeamResponse> {
  const { platform, leagueId } = params;
  return unwrap(
    api.GET('/api/v1/start-bench/rest-of-season', { params: { query: { platform, leagueId } } }),
  );
}

/** Every club's games between `start` and `end`: who plays, against whom, home or away. */
export async function streamerPlannerTeams(params: {
  readonly start: string;
  readonly end: string;
}): Promise<ScheduleStrengthResponse> {
  const { start, end } = params;
  return unwrap(api.GET('/api/v1/streamer-planner/teams', { params: { query: { start, end } } }));
}
