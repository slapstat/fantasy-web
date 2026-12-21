import type { ProjectionResponse } from '../../src/app/api/models/projection-response';
import { loadProjection } from './projection-api';

/**
 * Angular's `ProjectionBoardCache` (`src/app/services/projection-board-cache.ts`): boards
 * downloaded once for as long as a page is open, so picking through a list of them and back costs
 * one fetch each, and the page that both previews a board and then acts on it (the new-projection
 * page previews a copy and creates from it) pays for it once.
 *
 * Deliberately not module-wide: a board edited in the editor and looked at again afterwards has to
 * come back changed. A page makes one when it is drawn (`useState(() => new BoardCache())`) and
 * hands it to what inside it reads boards, which ties the cache's life to the page's.
 *
 * The request is held from the moment it is sent, where Angular's held a board once it had
 * landed: the page's read and its preview's start together when a board is picked, and holding
 * only what has landed sent both. A failed request is let go, so the next ask tries again.
 */
export class BoardCache {
  private readonly boards = new Map<string, Promise<ProjectionResponse>>();

  load(id: string): Promise<ProjectionResponse> {
    const held = this.boards.get(id);
    if (held) {
      return held;
    }
    const loading = loadProjection(id);
    this.boards.set(id, loading);
    loading.catch(() => {
      // Only the request that failed, not one a later ask has put in its place.
      if (this.boards.get(id) === loading) {
        this.boards.delete(id);
      }
    });
    return loading;
  }
}
