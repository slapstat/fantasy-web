import { Pipe, PipeTransform } from '@angular/core';
import { relativeTime } from './relative-time';

@Pipe({
  name: 'relativeTime',
  standalone: true,
})
export class RelativeTimePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return relativeTime(value);
  }
}
