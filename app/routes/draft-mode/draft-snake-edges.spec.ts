import { describe, expect, it } from 'vitest';
import type { DraftPick } from '../../../src/app/api/models/draft-pick';
import type { DraftState } from '../../../src/app/api/models/draft-state';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import { DraftRoster } from '../../../src/app/draft-mode/draft-roster';
import { DraftSnake } from '../../../src/app/draft-mode/draft-snake';
import type { Player } from '../../../src/app/models/player.model';
import type { SkaterStats } from '../../../src/app/models/projection.model';
import type { DraftModeCalls } from './draft-mode-api';
import { createDraftModePage, type DraftModePage } from './draft-mode-page';

// The snake order's edges, which `draft-snake.service.spec.ts` (three teams through round three,
// one team's picks, the five ways a board is refused) leaves out. Each case is pinned as the code
// does it today, not as it perhaps should: the ones that read as faults say so.

const snake = new DraftSnake();

/** The team on the clock for each of the first `count` picks. */
const teamsFor = (order: string[], count: number) =>
  Array.from({ length: count }, (_, index) => snake.slotForPick(index + 1, order)?.teamId);

/** Every pick of `rounds` rounds made by the team whose slot it is, the player's id its number. */
const snakeBoard = (order: string[], rounds: number): DraftPick[] =>
  Array.from({ length: order.length * rounds }, (_, index) => ({
    playerId: index + 1,
    teamId: snake.slotForPick(index + 1, order)!.teamId,
  }));

describe('DraftSnake at the edges of a snake draft', () => {
  describe('slotForPick', () => {
    it('snakes five teams over four rounds: each team once a round, reversed every other round', () => {
      const order = ['a', 'b', 'c', 'd', 'e'];

      expect(teamsFor(order, 20)).toEqual([
        ...['a', 'b', 'c', 'd', 'e'],
        ...['e', 'd', 'c', 'b', 'a'],
        ...['a', 'b', 'c', 'd', 'e'],
        ...['e', 'd', 'c', 'b', 'a'],
      ]);
      // The turn: the last seat ends one round and starts the next.
      expect(snake.slotForPick(5, order)).toEqual({
        overallPick: 5,
        round: 1,
        pickInRound: 5,
        teamId: 'e',
      });
      expect(snake.slotForPick(6, order)).toEqual({
        overallPick: 6,
        round: 2,
        pickInRound: 1,
        teamId: 'e',
      });
      expect(snake.slotForPick(20, order)).toEqual({
        overallPick: 20,
        round: 4,
        pickInRound: 5,
        teamId: 'a',
      });
    });

    it('runs three teams on through rounds four to six as through the first three', () => {
      const order = ['a', 'b', 'c'];

      expect(teamsFor(order, 18).slice(7)).toEqual([
        ...['b', 'c'],
        ...['c', 'b', 'a'],
        ...['a', 'b', 'c'],
        ...['c', 'b', 'a'],
      ]);
      expect(snake.slotForPick(12, order)).toEqual({
        overallPick: 12,
        round: 4,
        pickInRound: 3,
        teamId: 'a',
      });
      expect(snake.slotForPick(13, order)).toEqual({
        overallPick: 13,
        round: 5,
        pickInRound: 1,
        teamId: 'a',
      });
    });

    it('gives a single-team order every pick, one round per pick', () => {
      for (const pick of [1, 2, 3, 4]) {
        expect(snake.slotForPick(pick, ['solo'])).toEqual({
          overallPick: pick,
          round: pick,
          pickInRound: 1,
          teamId: 'solo',
        });
      }
    });

    it('has no end of its own: a pick past the last of the board still gets a slot', () => {
      // Three teams drafting two rounds hold six picks; the order goes on snaking after them.
      const order = ['a', 'b', 'c'];

      expect(snake.slotForPick(7, order)).toEqual({
        overallPick: 7,
        round: 3,
        pickInRound: 1,
        teamId: 'a',
      });
      expect(snake.slotForPick(1000, order)).toEqual({
        overallPick: 1000,
        round: 334,
        pickInRound: 1,
        teamId: 'c',
      });
    });

    // Nothing asks for pick 0 (the page asks for picks made + 1, and a removal's preview for the
    // pick before one that is at least the second), so this is where the arithmetic leaves it.
    it('reads pick 0 as a round 0 that names no team', () => {
      expect(snake.slotForPick(0, ['a', 'b', 'c'])).toStrictEqual({
        overallPick: 0,
        round: 0,
        pickInRound: 0,
        teamId: undefined,
      });
    });
  });

  describe("a team's own picks, by its seat", () => {
    const four = ['a', 'b', 'c', 'd'];

    it('gives the first seat picks 1, 2n, 2n + 1 and 4n: the longest waits between turns', () => {
      expect(snake.picksForTeam(snakeBoard(four, 4), 'a')).toEqual([1, 8, 9, 16]);
    });

    it('gives the last seat the turn: picks n and n + 1, then 3n and 3n + 1', () => {
      expect(snake.picksForTeam(snakeBoard(four, 4), 'd')).toEqual([4, 5, 12, 13]);
    });

    it('gives a middle seat one pick a round, mirrored about the middle of the order', () => {
      expect(snake.picksForTeam(snakeBoard(four, 4), 'b')).toEqual([2, 7, 10, 15]);
    });

    it('gives the exact middle of an odd order a pick every n picks', () => {
      const five = ['a', 'b', 'c', 'd', 'e'];

      expect(snake.picksForTeam(snakeBoard(five, 4), 'c')).toEqual([3, 8, 13, 18]);
    });
  });

  // A keeper is a pick already on the board for a team that is not the one whose slot it sits in.
  describe("keepers: picks on the board whose team is not the snake slot's", () => {
    // Two teams, A first. Pick 1 is A's slot, but B kept player 10 there.
    const board: DraftPick[] = [
      { playerId: 10, teamId: 'b' },
      { playerId: 20, teamId: 'b' },
      { playerId: 30, teamId: 'b' },
      { playerId: 40, teamId: 'a' },
    ];

    it('counts a keeper for the team that holds it, not the team whose slot it sits in', () => {
      expect(snake.slotForPick(1, ['a', 'b'])?.teamId).toBe('a');
      expect(snake.picksForTeam(board, 'b')).toEqual([10, 20, 30]);
      expect(snake.picksForTeam(board, 'a')).toEqual([40]);
    });

    it("seats a keeper on its holder's roster ahead of the picks made after it", () => {
      const centre = (id: number): Player => ({
        id,
        type: 'skater',
        name: `Centre ${id}`,
        positions: new Set(['C']),
        stats: {} as SkaterStats,
      });
      const players = new Map([10, 20, 30].map((id) => [id, centre(id)]));
      const slots = { c: 1, lw: 0, rw: 0, w: 0, f: 0, d: 0, util: 1, bn: 1, g: 0 };

      const roster = new DraftRoster().deriveRoster(snake.picksForTeam(board, 'b'), players, slots);

      expect(roster.slots.map((slot) => [slot.id, slot.playerId])).toEqual([
        ['c-0', 10],
        ['util-0', 20],
        ['bn-0', 30],
      ]);
      expect(roster.unplaced).toEqual([]);
    });

    describe('removed from on the page, which puts every pick left back in its snake slot', () => {
      const teams: DraftState['teams'] = [
        { id: 'a', name: 'A', mine: true },
        { id: 'b', name: 'B', mine: false },
      ];

      /** Draft Mode's page model on a saved board, framework-free: no React draws it here. */
      async function openBoard(picks: DraftPick[]): Promise<DraftModePage> {
        const projection: ProjectionResponse = {
          id: 'p1',
          kind: 'draft',
          name: 'Keepers',
          season: '20262027',
          autoNamed: false,
          createdAt: '2026-06-01T00:00:00Z',
          updatedAt: '2026-06-01T00:00:00Z',
          data: {
            settings: {
              scoringType: 'points',
              statWeights: { goals: 1 },
              activeScoringColumns: ['goals'],
              activeUtilityColumns: ['gp'],
              scaleSettings: {},
              decimalSettings: { goals: 0 },
              useDefaultDecimals: false,
              rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 1, util: 1, bn: 1, g: 1 },
            },
            players: [],
            draft: { teams, order: ['a', 'b'], picks },
          },
        };
        const notAsked = () => new Promise<never>(() => undefined);
        const calls: DraftModeCalls = {
          loadProjection: () => Promise.resolve(projection),
          getPlayers: () => Promise.resolve([]),
          listAll: notAsked,
          createProjection: notAsked,
          startDraft: notAsked,
          renameProjection: notAsked,
          updateProjection: () => Promise.resolve(projection),
          leagueDraft: notAsked,
        };
        const page = createDraftModePage({
          calls,
          navigate: () => undefined,
          notifications: { notice: () => undefined, error: () => undefined },
          capture: () => undefined,
          report: () => undefined,
          returnedTo: () => false,
          tiersEnabled: false,
        });
        page.attach({ url: '/drafts/p1', preset: null, board: null, id: 'p1' });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(page.phase()).toBe('draft');
        return page;
      }

      it("hands a keeper ahead of the removed pick to its slot's team, and the picks after it too", async () => {
        const page = await openBoard(board);

        page.removePick(2);

        // B's keeper at pick 1 is A's now, and A's pick 4, now pick 3, is B's.
        expect(page.picks()).toEqual([
          { playerId: 10, teamId: 'a' },
          { playerId: 30, teamId: 'b' },
          { playerId: 40, teamId: 'b' },
        ]);
        page.detach();
      });

      it("previews only the picks after the removed one, named by the slots' teams rather than their own", async () => {
        // A kept player 20 in B's slot at pick 2.
        const page = await openBoard([
          { playerId: 10, teamId: 'a' },
          { playerId: 20, teamId: 'a' },
          { playerId: 30, teamId: 'b' },
          { playerId: 40, teamId: 'a' },
        ]);

        page.requestRemovePick(1);

        // The keeper is said to move from B to A, though it was A's all along and stays A's.
        expect(
          page
            .removalPreview()
            ?.changes.map((change) => [
              change.playerId,
              change.oldTeamName,
              change.newTeamName,
              change.teamChanged,
            ]),
        ).toEqual([
          [20, 'B', 'A', true],
          [30, 'B', 'B', false],
          [40, 'A', 'B', true],
        ]);

        page.confirmRemovePick();

        expect(page.picks()).toEqual([
          { playerId: 20, teamId: 'a' },
          { playerId: 30, teamId: 'b' },
          { playerId: 40, teamId: 'b' },
        ]);
        page.detach();
      });
    });
  });

  describe('isValidDraft on a board that is not whole', () => {
    const teams: DraftState['teams'] = [
      { id: 'a', name: 'A', mine: true },
      { id: 'b', name: 'B', mine: false },
    ];
    const board = (draft: Partial<DraftState>): DraftState => ({
      teams,
      order: ['a', 'b'],
      picks: [],
      ...draft,
    });

    it('refuses a board with no teams and no order', () => {
      expect(snake.isValidDraft(board({ teams: [], order: [] }))).toBe(false);
    });

    it('refuses a board whose order is empty, or not there at all', () => {
      expect(snake.isValidDraft(board({ order: [] }))).toBe(false);
      expect(snake.isValidDraft({ teams, picks: [] } as unknown as DraftState)).toBe(false);
    });

    // Nothing is checked before the teams are counted, so a board saved without them throws where
    // one without an order is refused.
    it('throws on a board with no teams at all', () => {
      expect(() =>
        snake.isValidDraft({ order: ['a', 'b'], picks: [] } as unknown as DraftState),
      ).toThrow(TypeError);
    });

    it('refuses an order that leaves a team out', () => {
      expect(snake.isValidDraft(board({ order: ['a'] }))).toBe(false);
      expect(
        snake.isValidDraft(
          board({ teams: [...teams, { id: 'c', name: 'C', mine: false }], order: ['a', 'b'] }),
        ),
      ).toBe(false);
    });

    it('refuses an order naming a team the board does not have', () => {
      expect(snake.isValidDraft(board({ order: ['a', 'x'] }))).toBe(false);
      expect(snake.isValidDraft(board({ order: ['a', 'b', 'x'] }))).toBe(false);
    });

    it('refuses a board where no team is mine', () => {
      expect(
        snake.isValidDraft(board({ teams: teams.map((team) => ({ ...team, mine: false })) })),
      ).toBe(false);
    });

    // Only the set of teams in the order is compared, so a team listed twice passes, and drafts
    // twice a round.
    it('accepts an order that names a team twice, so long as every team is in it', () => {
      expect(snake.isValidDraft(board({ order: ['a', 'b', 'a'] }))).toBe(true);
      expect(teamsFor(['a', 'b', 'a'], 6)).toEqual(['a', 'b', 'a', 'a', 'b', 'a']);
    });

    it('accepts two teams under one id, with that id once in the order', () => {
      expect(
        snake.isValidDraft(
          board({
            teams: [
              { id: 'a', name: 'A', mine: true },
              { id: 'a', name: 'A again', mine: false },
            ],
            order: ['a'],
          }),
        ),
      ).toBe(true);
    });
  });
});
