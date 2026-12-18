import { createDefaultProjectionState } from '../../src/app/draft-projection/projection-defaults';
import type { Player } from '../../src/app/models/player.model';
import type { ProjectionData } from '../../src/app/api/models/projection-data';
import type { SharedPlayer } from '../../src/app/api/models/shared-player';
import { ProjectionCalculation } from '../../src/app/services/projection-calculation';
import { ProjectionRanking } from '../../src/app/services/projection-ranking';
import { ProjectionSerializer } from '../../src/app/services/projection-serializer-core';
import type { ProjectionState } from '../../src/app/services/projection-serializer';
import { rowsToPublish } from '../../src/app/services/projection-share-rows';
import { StatInfo } from '../../src/app/services/stat-info';
import type { ImportPlan } from '../../src/app/shared/spreadsheet-import/spreadsheet-import';
import { linesFromSheet } from '../../src/app/shared/spreadsheet-import/spreadsheet-import';

/**
 * The model code React's pages run on a projection, one of each, as Angular's root injector holds
 * one of each service: the serializer, the stat facts and the editor's ranking. Heavy, so only the
 * deferred halves of the pages that need it import this module (sharing, a spreadsheet import).
 */
const serializer = new ProjectionSerializer();
const statInfo = new StatInfo();
const ranking = new ProjectionRanking(new ProjectionCalculation());

/**
 * A board holding the whole pool with the sheet's stats on the players it names: Angular's
 * `SpreadsheetImportButtonComponent.save`. Every player the sheet does not name starts empty, and
 * so does one who joins the pool later.
 */
export function spreadsheetProjectionData(
  players: readonly Player[],
  plan: ImportPlan,
): ProjectionData {
  return serializer.toProjectionData({
    ...createDefaultProjectionState((key) => statInfo.isRateStat(key)),
    playerBasis: 'blank',
    playerProjections: linesFromSheet(players, plan.stats),
  } satisfies ProjectionState);
}

/** The rows a share publishes for a saved projection, ranked as the editor ranks it. */
export function sharedRows(data: ProjectionData, players: Player[]): SharedPlayer[] {
  return rowsToPublish(ranking, serializer.fromProjectionData(data), players);
}
