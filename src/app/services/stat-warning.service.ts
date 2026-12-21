import { Injectable } from '@angular/core';
import { StatWarningRules } from './stat-warning';

export * from './stat-warning';

/** `StatWarningRules`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class StatWarningService extends StatWarningRules {}
