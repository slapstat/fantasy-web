import { Pipe, PipeTransform } from '@angular/core';
import { StatKey } from '../models/stat-key.model';
import { STAT_FULL_NAMES, STAT_LABELS } from './stat-names';

export { STAT_FULL_NAMES } from './stat-names';

@Pipe({
  name: 'statTooltip',
  standalone: true,
})
export class StatTooltipPipe implements PipeTransform {
  transform(key: StatKey): string | null {
    const fullName = STAT_FULL_NAMES[key];
    return fullName === STAT_LABELS[key] ? null : fullName;
  }
}
