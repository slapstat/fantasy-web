import { inject, Injectable } from '@angular/core';
import { from, map, Observable } from 'rxjs';
import { Api } from '../api/api';
import { streamerPlannerFreeAgents } from '../api/fn/streamer-planner/streamer-planner-free-agents';
import { streamerPlannerPoolFreeAgents } from '../api/fn/streamer-planner/streamer-planner-pool-free-agents';
import { LeaguePlatform } from './league-choice.service';
import { FreeAgentWeek, toWeek } from './streamer-planner-free-agents';

/** The shapes and the mapping, framework-free, so React's planner reads them too. */
export type { FreeAgent, FreeAgentWeek } from './streamer-planner-free-agents';

@Injectable({ providedIn: 'root' })
export class StreamerPlannerFreeAgentsService {
  private readonly api = inject(Api);

  freeAgents(
    platform: LeaguePlatform,
    leagueId: string,
    start: string,
    end: string,
  ): Observable<FreeAgentWeek> {
    return from(
      this.api.invoke(streamerPlannerFreeAgents, { platform, leagueId, start, end }),
    ).pipe(map(toWeek));
  }

  /**
   * The admins' demo: no league, every player Yahoo rosters in at most `maxPercentRostered` of
   * its leagues standing in for a league's free agents.
   */
  poolFreeAgents(
    start: string,
    end: string,
    maxPercentRostered: number,
  ): Observable<FreeAgentWeek> {
    return from(
      this.api.invoke(streamerPlannerPoolFreeAgents, { start, end, maxPercentRostered }),
    ).pipe(map(toWeek));
  }
}
