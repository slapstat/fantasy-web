import { inject, Injectable } from '@angular/core';
import { ProjectionCalculationService } from './projection-calculation.service';
import { ProjectionRanking } from './projection-ranking';

export * from './projection-ranking';

/** `ProjectionRanking`, as Angular injects it, over the injected calculation. */
@Injectable({ providedIn: 'root' })
export class ProjectionRankingService extends ProjectionRanking {
  constructor() {
    super(inject(ProjectionCalculationService));
  }
}
