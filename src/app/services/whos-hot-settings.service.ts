import { Injectable } from '@angular/core';
import { WhosHotSettingsStorage } from './whos-hot-settings';

export * from './whos-hot-settings';

/** `WhosHotSettingsStorage`, as Angular injects it. */
@Injectable({
  providedIn: 'root',
})
export class WhosHotSettingsService extends WhosHotSettingsStorage {}
