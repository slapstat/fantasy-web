import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { ApiConfiguration } from '../api/api-configuration';
import { skaterSplits } from '../api/fn/projection-model/skater-splits';
import { goalieSplits } from '../api/fn/projection-model/goalie-splits';
import { splitSeasons } from '../api/fn/projection-model/split-seasons';
import { leagueRosteredPlayers } from '../api/fn/leagues/league-rostered-players';
import { SplitSeasonListResponse } from '../api/models/split-season-list-response';
import {
  GameSpan,
  HotPlayer,
  MAX_PLAYERS,
  RosterLeague,
  toGoalie,
  toSkater,
} from './whos-hot-splits';

export * from './whos-hot-splits';

@Injectable({
  providedIn: 'root',
})
export class WhosHotService {
  /**
   * The generated operations are called directly rather than through {@link Api}, whose `invoke`
   * hands back a promise. A promise cannot be cancelled, so an abandoned span — the caller moves
   * the range again before this one lands — would keep running to completion at the server.
   * Staying with the observable lets the caller's unsubscribe abort the request in flight, which
   * is what keeps a drag across the slider from becoming a burst the edge rate-limiter rejects.
   */
  private readonly http = inject(HttpClient);
  private readonly rootUrl = inject(ApiConfiguration).rootUrl;

  /**
   * Every season the leaderboard can measure, with its own length and how far it has got, and
   * the season to open on: the newest with a game played, so last season until the new one is
   * underway.
   */
  seasons(): Observable<SplitSeasonListResponse> {
    return splitSeasons(this.http, this.rootUrl).pipe(map((sent) => sent.body));
  }

  /**
   * Every player a team in the league holds today, by the pool's id — which is what a board row
   * is keyed by, so "available" is simply every row not in here.
   */
  rosteredPlayerIds(league: RosterLeague): Observable<ReadonlySet<number>> {
    return leagueRosteredPlayers(this.http, this.rootUrl, league).pipe(
      map((sent) => new Set(sent.body.playerIds)),
    );
  }

  splits(span: GameSpan): Observable<HotPlayer[]> {
    const params = {
      season: span.season,
      fromGame: span.fromGame,
      toGame: span.toGame,
      lastGames: span.lastGames,
      limit: MAX_PLAYERS,
    };
    return forkJoin({
      skaters: skaterSplits(this.http, this.rootUrl, params).pipe(map((sent) => sent.body)),
      goalies: goalieSplits(this.http, this.rootUrl, params).pipe(map((sent) => sent.body)),
    }).pipe(map(({ skaters, goalies }) => [...skaters.map(toSkater), ...goalies.map(toGoalie)]));
  }
}
