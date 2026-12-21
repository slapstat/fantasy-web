import { Injectable } from '@angular/core';
import { PositionFilterRules } from './position-filter';

export * from './position-filter';

/** `PositionFilterRules`, as Angular injects it. */
@Injectable({
  providedIn: 'root',
})
export class PositionFilterService extends PositionFilterRules {}
