import { Pipe, PipeTransform } from '@angular/core';
import { formatToi } from './format-toi';

@Pipe({
  name: 'formatToi',
  standalone: true,
})
export class FormatToiPipe implements PipeTransform {
  /** `formatToi`, whose comment says why it rounds. */
  transform(totalSeconds: number): string {
    return formatToi(totalSeconds);
  }
}
