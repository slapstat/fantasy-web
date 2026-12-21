import { Injectable } from '@angular/core';
import { ProjectionUpdateRules } from './projection-update';

export * from './projection-update';

/** `ProjectionUpdateRules`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class ProjectionUpdateService extends ProjectionUpdateRules {}
