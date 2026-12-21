import { fireEvent, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import { DEFAULT_ROSTER_SLOTS } from '../../../src/app/draft-projection/projection-defaults';
import { loadTooltips } from '../tooltip/tooltip';
import { LeagueSettingsMenu, type LeagueSettingsMenuProps } from './league-settings-menu';

// Angular's league-settings-menu.spec.ts, case for case. Angular's mocks the help tip and the
// roster grid; this one draws the real ones, and where Angular's calls an input handler with a
// made-up event or reads a model, this one fires `input` on the drawn field and reads what the
// menu says.
describe('LeagueSettingsMenu', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  const draw = (overrides: Partial<LeagueSettingsMenuProps> = {}) => {
    const props = {
      scoringType: 'category' as const,
      syncedLeagueName: null,
      onManageSync: vi.fn<() => void>(),
      onLeagueSizeChange: vi.fn<(size: number) => void>(),
      onRosterSlotsChange: vi.fn<(slots: RosterSlots) => void>(),
      onMinGoalieGamesChange: vi.fn<(games: number) => void>(),
      ...overrides,
    };
    return { ...render(<LeagueSettingsMenu {...props} />), props };
  };

  const field = (container: HTMLElement, selector: string) =>
    container.querySelector<HTMLInputElement>(selector)!;

  it('says nothing about a league while none has been imported', () => {
    const { container } = draw();
    expect(container.querySelectorAll('.sync-provenance')).toHaveLength(0);
  });

  it('names the league the settings came from once one is connected', () => {
    const { container } = draw({ syncedLeagueName: 'Puck Luck Dynasty' });

    const provenance = container.querySelector('.sync-provenance')!;
    expect(provenance.textContent).toContain('Puck Luck Dynasty');
  });

  it('asks the page to reopen the import flow from the menu', async () => {
    const { container, props } = draw({ syncedLeagueName: 'Puck Luck Dynasty' });

    const action = [...container.querySelectorAll<HTMLElement>('.menu-item')].find((item) =>
      item.textContent.includes('Re-sync'),
    )!;
    await userEvent.click(action);

    expect(props.onManageSync).toHaveBeenCalled();
  });

  it('hides the category-only ranking fields in a points league', () => {
    const { container } = draw({ scoringType: 'points' });
    expect(container.querySelectorAll('#league-size-input')).toHaveLength(0);
    expect(container.querySelectorAll('#min-goalie-games-input')).toHaveLength(0);
  });

  it('does not carry the stat weights, which are set in the header row instead', () => {
    const { container } = draw({ scoringType: 'points' });

    expect(container.querySelectorAll('.weight-list')).toHaveLength(0);
    expect(container.querySelectorAll('input[type="number"]')).toHaveLength(0);
  });

  it('explains the goalie minimum in a tip rather than a paragraph of the menu', () => {
    const { container } = draw();

    expect(container.querySelectorAll('app-help-tip')).toHaveLength(1);
    // No prose under the fields: a note appears only once a synced league holds them.
    expect(container.querySelectorAll('.menu-note')).toHaveLength(0);
  });

  it('heads every section with the same class and sentence-cased text', () => {
    const { container } = draw();

    // One class means one font treatment, and the uppercasing stays the stylesheet's business
    // rather than something each heading spells out for itself.
    const headings = [...container.querySelectorAll('.menu-title')].map((h) =>
      h.textContent.trim(),
    );
    expect(headings).toEqual(['League setup', 'Roster slots']);
  });

  it('clamps league size and the goalie games minimum to their allowed range', () => {
    const { container, props } = draw();

    fireEvent.input(field(container, '#league-size-input'), { target: { value: '99' } });
    expect(props.onLeagueSizeChange).toHaveBeenLastCalledWith(30);
    expect(field(container, '#league-size-input').value).toEqual('30');

    fireEvent.input(field(container, '#min-goalie-games-input'), { target: { value: '-5' } });
    expect(props.onMinGoalieGamesChange).toHaveBeenLastCalledWith(0);
    expect(field(container, '#min-goalie-games-input').value).toEqual('0');
  });

  it('writes nothing while what is typed is no number yet, and clamps a number as it is typed', () => {
    const { container, props } = draw({ leagueSize: 12, minGoalieGames: 20 });
    const size = field(container, '#league-size-input');
    const minimum = field(container, '#min-goalie-games-input');

    // A number field reports a "-" or "." typed first as no value at all, which is no size: it
    // was read as 0, clamped to 2 and written over what was being typed.
    fireEvent.input(size, { target: { value: '' } });
    fireEvent.input(minimum, { target: { value: '' } });

    expect(props.onLeagueSizeChange).not.toHaveBeenCalled();
    expect(size.value).toEqual('');
    expect(props.onMinGoalieGamesChange).not.toHaveBeenCalled();
    expect(minimum.value).toEqual('');

    // A number is still clamped as it is typed: the "1" of 14 is held to 2 before the "4".
    fireEvent.input(size, { target: { value: '1' } });
    expect(props.onLeagueSizeChange).toHaveBeenLastCalledWith(2);
    expect(size.value).toEqual('2');
  });

  it("holds the league's size and roster once it is imported, and leaves the goalie minimum", () => {
    const { container } = draw({ syncedLeagueName: 'HHL' });

    expect(field(container, '#league-size-input').disabled).toBe(true);
    const rosterFields = [...container.querySelectorAll<HTMLInputElement>('.roster-slot input')];
    expect(rosterFields).toHaveLength(9);
    expect(rosterFields.every((each) => each.disabled)).toBe(true);
    expect(field(container, '#min-goalie-games-input').disabled).toBe(false);
    expect(container.querySelector('.menu-note')?.textContent).toContain('Set by HHL');
  });

  it('ignores a size typed while the league holds it', () => {
    const { container, props } = draw({ syncedLeagueName: 'HHL', leagueSize: 14 });

    // The field is disabled, so no reader can type there; the event reaches the handler anyway,
    // as Angular's spec calls it, and the handler holds the size.
    fireEvent.input(field(container, '#league-size-input'), { target: { value: '20' } });

    expect(props.onLeagueSizeChange).not.toHaveBeenCalled();
  });

  // Beyond Angular's spec: what the three two-way bindings carry in and out.
  it('shows the values it is given, says a change only when there is one, and edits the roster', () => {
    const roster: RosterSlots = { ...DEFAULT_ROSTER_SLOTS, d: 4 };
    const { container, props } = draw({ leagueSize: 10, minGoalieGames: 25, rosterSlots: roster });

    expect(field(container, '#league-size-input').value).toEqual('10');
    expect(field(container, '#league-size-input').getAttribute('max')).toEqual('30');
    expect(field(container, '#min-goalie-games-input').value).toEqual('25');
    expect(field(container, '#min-goalie-games-input').getAttribute('max')).toEqual('84');

    // 10.4 rounds to the 10 it holds: a model set to its own value says nothing.
    fireEvent.input(field(container, '#league-size-input'), { target: { value: '10.4' } });
    expect(props.onLeagueSizeChange).not.toHaveBeenCalled();

    const dField = [...container.querySelectorAll('.roster-slot')]
      .find((slot) => slot.querySelector('.roster-slot-label')?.textContent === 'D')!
      .querySelector('input')!;
    fireEvent.input(dField, { target: { value: '6' } });
    expect(props.onRosterSlotsChange).toHaveBeenLastCalledWith({ ...roster, d: 6 });
  });
});
