import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PendingPresses } from './pending-press';

export type { PendingPress, SharedAction } from './pending-press';

/** `PendingPresses`, as Angular injects it. */
@Injectable({ providedIn: 'root' })
export class PendingCopyService extends PendingPresses {
  constructor() {
    // None while a page is prerendered at build time, where there is no visitor and no press.
    super(isPlatformBrowser(inject(PLATFORM_ID)) ? sessionStorage : null);
  }
}
