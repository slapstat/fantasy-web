import { Injectable } from '@angular/core';
import { DraftRoster } from './draft-roster';

export * from './draft-roster';

/** `DraftRoster`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class DraftRosterService extends DraftRoster {}
