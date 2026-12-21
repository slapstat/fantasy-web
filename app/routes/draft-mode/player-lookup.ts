import { createContext, useContext } from 'react';
import { DraftPlayerLookup } from '../../../src/app/draft-mode/draft-player-lookup';

/**
 * Angular's `DraftPlayerLookupService`, provided by `DraftModeComponent` for itself and its
 * panels: the pool the board is drafted from, as one `DraftPlayerLookup` the page hands down. A new
 * pool is a new lookup, so every panel that reads it draws again, as the service's signal does.
 */
export const DraftPlayerLookupContext = createContext<DraftPlayerLookup>(new DraftPlayerLookup());

export function useDraftPlayerLookup(): DraftPlayerLookup {
  return useContext(DraftPlayerLookupContext);
}
