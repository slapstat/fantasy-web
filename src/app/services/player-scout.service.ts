import { inject, Injectable } from '@angular/core';
import { from, map, Observable } from 'rxjs';
import { Api } from '../api/api';
import { playerScoutMyTeam } from '../api/fn/player-scout/player-scout-my-team';
import { playerScoutPlayers } from '../api/fn/player-scout/player-scout-players';
import { LeaguePlatform } from './league-choice.service';
import {
  ScoutList,
  ScoutQuery,
  ScoutTeamAnswer,
  toScoutList,
  toScoutTeamAnswer,
} from './player-scout';

// What the page reads of the BFF's answers lives framework-free in player-scout.ts, which React's
// page reads too; this is Angular's way to ask for them.
export * from './player-scout';

@Injectable({ providedIn: 'root' })
export class PlayerScoutService {
  private readonly api = inject(Api);

  /**
   * Every player in the league the model projects, with its view of him now and on the query's
   * day.
   */
  players(platform: LeaguePlatform, leagueId: string, query: ScoutQuery): Observable<ScoutList> {
    return from(
      this.api.invoke(playerScoutPlayers, {
        platform,
        leagueId,
        since: query.since ?? undefined,
      }),
    ).pipe(map(toScoutList));
  }

  myTeam(platform: LeaguePlatform, leagueId: string): Observable<ScoutTeamAnswer> {
    return from(this.api.invoke(playerScoutMyTeam, { platform, leagueId })).pipe(
      map(toScoutTeamAnswer),
    );
  }
}
