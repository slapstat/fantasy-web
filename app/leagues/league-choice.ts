import {
  type ChosenLeague,
  forgetStoredLeagueChoice,
  type LeaguePlatform,
  readLeagueChoice,
  storeLeagueChoice,
} from '../../src/app/services/league-choice';
import { createStore } from '../store';

export type { ChosenLeague, LeaguePlatform };

/**
 * Angular's `LeagueChoiceService`: the league the user last chose, on whichever page, remembered
 * on this device. Its comment says why every picker opens on it. Nothing is remembered on a page
 * rendered at build time, which reads no storage.
 */
export const leagueChoice = {
  league: createStore<ChosenLeague | null>(readStored(), null),

  choose(league: ChosenLeague): void {
    this.league.set(league);
    storeLeagueChoice(league);
  },

  forget(): void {
    this.league.set(null);
    forgetStoredLeagueChoice();
  },

  /** The remembered league, where it is on the platform asked about. */
  on(platform: LeaguePlatform): ChosenLeague | null {
    const league = this.league.get();
    return league?.platform === platform ? league : null;
  },
};

/** What storage holds, outside a browser nothing. */
function readStored(): ChosenLeague | null {
  return typeof window === 'undefined' ? null : readLeagueChoice();
}
