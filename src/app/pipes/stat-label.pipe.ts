import { Pipe, PipeTransform } from '@angular/core';
import { StatKey } from '../models/stat-key.model';
import { STAT_LABELS } from './stat-names';

export { STAT_LABELS } from './stat-names';

@Pipe({
  name: 'statLabel',
  standalone: true,
})
export class StatLabelPipe implements PipeTransform {
  transform(key: StatKey): string {
    return STAT_LABELS[key];
  }
}
