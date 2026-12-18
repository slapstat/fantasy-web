import { Injectable } from '@angular/core';
import { ProjectionData } from '../api/models/projection-data';
import {
  clearPendingProjection,
  peekPendingProjection,
  stashPendingProjection,
} from './pending-projection';

/**
 * The landing demo's edits on their way across sign-in (`pending-projection.ts`, framework-free
 * so React's pages redeem the same stash), as Angular injects them.
 */
@Injectable({ providedIn: 'root' })
export class PendingProjectionService {
  stash(data: ProjectionData): void {
    stashPendingProjection(data);
  }

  peek(): ProjectionData | null {
    return peekPendingProjection();
  }

  clear(): void {
    clearPendingProjection();
  }
}
