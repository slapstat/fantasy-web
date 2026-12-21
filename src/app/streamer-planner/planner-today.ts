import { InjectionToken } from '@angular/core';
import { hockeyNight } from './planner-schedule';

// Moved here from planner-schedule.ts, so that file holds no Angular and React's Start/Bench can
// import it (docs/REACT-MIGRATION.md, "Shared, never copied").

/**
 * Today as the NHL counts nights, as the API spells a date. A night is dated where it is played, in
 * North America, so a reader in Europe is a calendar day ahead while that night's games are still to
 * come: at 00:30 in Stockholm Thursday's games have not started. A night therefore stays open until
 * 01:00 Eastern the next morning (07:00 in Stockholm). Its games may still be running then, but the
 * latest puck drop, 22:30 Eastern, is long past, and a lineup locks at puck drop: a
 * night no one can stream for any more is not a night to plan.
 */
export const PLANNER_TODAY = new InjectionToken<() => string>('PLANNER_TODAY', {
  providedIn: 'root',
  factory: () => () => hockeyNight(),
});
