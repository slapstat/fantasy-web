import { Injectable } from '@angular/core';
import { ProjectionCalculation } from './projection-calculation';

export * from './projection-calculation';

/** `ProjectionCalculation`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class ProjectionCalculationService extends ProjectionCalculation {}
