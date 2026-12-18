import { Injectable } from '@angular/core';
import { ProjectionSerializer } from './projection-serializer-core';

/** `ProjectionSerializer`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class ProjectionSerializerService extends ProjectionSerializer {}
