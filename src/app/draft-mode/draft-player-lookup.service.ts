import { computed, Injectable, signal } from '@angular/core';
import { Player } from '../models/player.model';
import { DraftPlayerLookup } from './draft-player-lookup';

/**
 * Player presentation lookups shared by the draft-mode panels. Provided at the
 * DraftModeComponent level so the orchestrator and its panels share one instance. The rules are
 * `DraftPlayerLookup`'s, which React's board reads too; this holds the pool in a signal.
 */
@Injectable()
export class DraftPlayerLookupService {
  private readonly lookup = signal(new DraftPlayerLookup());

  /** `DraftPlayerLookup.showAvatars`, whose comment says why it is decided over the pool. */
  readonly showAvatars = computed(() => this.lookup().showAvatars);

  setPlayers(players: Player[]): void {
    this.lookup.set(new DraftPlayerLookup(players));
  }

  name(playerId: number): string {
    return this.lookup().name(playerId);
  }

  team(playerId: number): string {
    return this.lookup().team(playerId);
  }

  positions(playerId: number): string[] {
    return this.lookup().positions(playerId);
  }

  headshot(playerId: number): string | undefined {
    return this.lookup().headshot(playerId);
  }

  initials(playerId: number): string {
    return this.lookup().initials(playerId);
  }

  primaryPosition(playerId: number): string {
    return this.lookup().primaryPosition(playerId);
  }
}
