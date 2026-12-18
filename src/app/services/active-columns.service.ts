import { inject, Injectable } from '@angular/core';
import { ActiveColumnRules } from './active-columns';
import { PositionFilterService } from './position-filter.service';
import { StatInfoService } from './stat-info.service';

export * from './active-columns';

/** `ActiveColumnRules`, as Angular injects it, over the injected filter and stat info. */
@Injectable({
  providedIn: 'root',
})
export class ActiveColumnsService extends ActiveColumnRules {
  constructor() {
    super(inject(PositionFilterService), inject(StatInfoService));
  }
}
