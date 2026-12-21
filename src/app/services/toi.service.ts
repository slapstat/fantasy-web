import { Injectable } from '@angular/core';
import { ToiRules } from './toi';

export * from './toi';

/** `ToiRules`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class ToiService extends ToiRules {}
