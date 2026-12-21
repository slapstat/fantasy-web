import { inject, Injectable } from '@angular/core';
import { PositionFilterService } from './position-filter.service';
import { TierRules } from './tier';

export * from './tier';

/** `TierRules`, as Angular injects it, over the injected position filter. */
@Injectable({ providedIn: 'root' })
export class TierService extends TierRules {
  constructor() {
    super(inject(PositionFilterService));
  }
}
