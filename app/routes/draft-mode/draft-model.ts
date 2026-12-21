import { DraftRoster } from '../../../src/app/draft-mode/draft-roster';
import { DraftSnake } from '../../../src/app/draft-mode/draft-snake';
import { ProjectionCalculation } from '../../../src/app/services/projection-calculation';
import { ProjectionRanking } from '../../../src/app/services/projection-ranking';
import { ProjectionSerializer } from '../../../src/app/services/projection-serializer-core';
import { PositionFilterRules } from '../../../src/app/services/position-filter';
import { StatInfo } from '../../../src/app/services/stat-info';
import { TierRules } from '../../../src/app/services/tier';

/**
 * The model code Draft Mode runs, one of each, as Angular's root injector holds one of each
 * service: the snake order, the roster, the ranking engine, the serializer, the stat facts, the
 * position filter and the tiers.
 */
export const snake = new DraftSnake();
export const rosterRules = new DraftRoster();
export const ranking = new ProjectionRanking(new ProjectionCalculation());
export const serializer = new ProjectionSerializer();
export const statInfo = new StatInfo();
export const positionFilter = new PositionFilterRules();
export const tierRules = new TierRules(positionFilter);
