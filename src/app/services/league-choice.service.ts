import { Injectable, signal } from '@angular/core';
import {
  ChosenLeague,
  forgetStoredLeagueChoice,
  LeaguePlatform,
  readLeagueChoice,
  storeLeagueChoice,
} from './league-choice';

export * from './league-choice';

/**
 * The league the user last chose, on whichever page they chose it, remembered on this device.
 *
 * <p>A manager looking at a league in one place almost always wants the same league in the next,
 * so every league picker opens on this one and every choice made in one of them is written back
 * (Alexander's call, 2026-10-05). It is a starting point, never a lock: a page that is about one
 * league already — a board synced from a league, a draft opened from a link — keeps its own, and
 * a Yahoo league the account no longer lists is let go of rather than opened on.
 *
 * <p>Kept on this device rather than on the account: it is a convenience, and losing it costs one
 * dropdown, so a browser that refuses storage is left with the pickers.
 */
@Injectable({ providedIn: 'root' })
export class LeagueChoiceService {
  readonly league = signal<ChosenLeague | null>(readLeagueChoice());

  choose(league: ChosenLeague): void {
    this.league.set(league);
    storeLeagueChoice(league);
  }

  forget(): void {
    this.league.set(null);
    forgetStoredLeagueChoice();
  }

  /** The remembered league, where it is on the platform asked about. */
  on(platform: LeaguePlatform): ChosenLeague | null {
    const league = this.league();
    return league?.platform === platform ? league : null;
  }
}
