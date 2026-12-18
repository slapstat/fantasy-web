import { Injectable } from '@angular/core';
import { StatInfo } from './stat-info';

export * from './stat-info';

/** `StatInfo`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class StatInfoService extends StatInfo {}
