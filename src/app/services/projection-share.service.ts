import { Injectable, inject } from '@angular/core';
import { Observable, from } from 'rxjs';
import { Api } from '../api/api';
import { getProjectionShare } from '../api/fn/projection-shares/get-projection-share';
import { shareProjection } from '../api/fn/projection-shares/share-projection';
import { getSharedProjection } from '../api/fn/shared-projections/get-shared-projection';
import { ShareLinkResponse } from '../api/models/share-link-response';
import { SharedPlayer } from '../api/models/shared-player';
import { SharedProjectionResponse } from '../api/models/shared-projection-response';
import { Player } from '../models/player.model';
import { ProjectionRankingService } from './projection-ranking.service';
import { ProjectionState } from './projection-serializer';
import { rowsToPublish, SHARED_PLAYER_LIMIT, toSharedPlayers } from './projection-share-rows';
import { ScoredProjection, ScoringType } from '../models/projection.model';

// Framework-free (`projection-share-rows.ts`), so React's pages publish the same rows.
export { SHARED_PLAYER_LIMIT } from './projection-share-rows';

@Injectable({
  providedIn: 'root',
})
export class ProjectionShareService {
  private readonly api = inject(Api);
  private readonly ranking = inject(ProjectionRankingService);

  getShare(projectionId: string): Observable<ShareLinkResponse> {
    return from(this.api.invoke(getProjectionShare, { id: projectionId }));
  }

  share(projectionId: string, players: SharedPlayer[]): Observable<ShareLinkResponse> {
    return from(this.api.invoke(shareProjection, { id: projectionId, body: { players } }));
  }

  /** Reads a published board: all of it, for any reader. */
  loadShared(token: string): Observable<SharedProjectionResponse> {
    return from(this.api.invoke(getSharedProjection, { token }));
  }

  /** {@link rowsToPublish} (`projection-share-rows.ts`), ranked as the editor ranks. */
  rowsToPublish(state: ProjectionState, pool: Player[]): SharedPlayer[] {
    return rowsToPublish(this.ranking, state, pool);
  }

  /** {@link toSharedPlayers} (`projection-share-rows.ts`). */
  toSharedPlayers(
    ranked: ScoredProjection[],
    playersById: Map<number, Player>,
    scoringType: ScoringType,
    count = SHARED_PLAYER_LIMIT,
  ): SharedPlayer[] {
    return toSharedPlayers(ranked, playersById, scoringType, count);
  }
}
