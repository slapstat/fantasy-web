import { Injectable } from '@angular/core';
import { DraftSnake } from './draft-snake';

export * from './draft-snake';

/** `DraftSnake`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class DraftSnakeService extends DraftSnake {}
