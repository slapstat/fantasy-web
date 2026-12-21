import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DraftState } from '../../../src/app/api/models/draft-state';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { Player } from '../../../src/app/models/player.model';
import type { SkaterStats } from '../../../src/app/models/projection.model';

const mocks = vi.hoisted(() => ({
  loadProjection: vi.fn(),
  getPlayers: vi.fn(),
  listAll: vi.fn(),
  createProjection: vi.fn(),
  startDraft: vi.fn(),
  renameProjection: vi.fn(),
  updateProjection: vi.fn(),
  leagueDraft: vi.fn(),
}));
vi.mock('./draft-mode-api', () => ({ draftModeCalls: mocks }));

const { renderDraftMode } = await import('./render-draft-mode');

const players: Player[] = [
  { id: 1, type: 'skater', name: 'McDavid', positions: new Set(['C']), stats: {} as SkaterStats },
  { id: 2, type: 'skater', name: 'Makar', positions: new Set(['D']), stats: {} as SkaterStats },
];
const draft: DraftState = {
  teams: [
    { id: 'team-me', name: 'My Team', mine: true },
    { id: 'team-1', name: 'Team 1', mine: false },
  ],
  order: ['team-me', 'team-1'],
  picks: [],
};
const projection: ProjectionResponse = {
  id: 'p1',
  kind: 'draft',
  name: 'My Projection',
  season: '20262027',
  autoNamed: true,
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T00:00:00Z',
  data: {
    settings: {
      scoringType: 'category',
      statWeights: { goals: 5 },
      activeScoringColumns: ['goals'],
      activeUtilityColumns: ['gp'],
      scaleSettings: {},
      decimalSettings: { goals: 0 },
      useDefaultDecimals: false,
      leagueSize: 12,
      rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 1, util: 1, bn: 1, g: 1 },
      minGoalieGames: 25,
    },
    players: [
      { playerId: 1, type: 'skater', stats: { utility: { gp: 82 }, scoring: { goals: 60 } } },
      { playerId: 2, type: 'skater', stats: { utility: { gp: 82 }, scoring: { goals: 20 } } },
    ],
    draft,
  } as never,
};

describe('Draft Mode (smoke)', () => {
  beforeEach(() => {
    mocks.loadProjection.mockResolvedValue(projection);
    mocks.getPlayers.mockResolvedValue(players);
    mocks.listAll.mockResolvedValue([]);
    mocks.updateProjection.mockResolvedValue(projection);
  });
  afterEach(() => vi.clearAllMocks());

  it('opens a saved draft on its board and drafts a player', async () => {
    const view = renderDraftMode('/drafts/p1');

    expect(await screen.findByText('My Projection')).toBeTruthy();
    expect(screen.getByText('My Team')).toBeTruthy();
    expect(view.page().phase()).toBe('draft');

    await act(async () => view.page().draftCurrent(1));

    expect(view.page().picks()).toEqual([{ playerId: 1, teamId: 'team-me' }]);
    expect(mocks.updateProjection).toHaveBeenCalledOnce();
    expect(view.page().saveStatus()).toBe('saved');
  });
});
