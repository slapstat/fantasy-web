import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LeagueSettingsMenuComponent } from './league-settings-menu';

describe('LeagueSettingsMenuComponent', () => {
  beforeEach(() => MockBuilder(LeagueSettingsMenuComponent));

  const getFixture = (overrides: object = {}) =>
    MockRender(LeagueSettingsMenuComponent, {
      scoringType: 'category',
      syncedLeagueName: null,
      ...overrides,
    });

  it('says nothing about a league while none has been imported', () => {
    getFixture();
    expect(ngMocks.findAll('.sync-provenance')).toHaveLength(0);
  });

  it('names the league the settings came from once one is connected', () => {
    getFixture({ syncedLeagueName: 'Puck Luck Dynasty' });

    const provenance = ngMocks.find('.sync-provenance');
    expect(provenance.nativeElement.textContent).toContain('Puck Luck Dynasty');
  });

  it('asks the page to reopen the import flow from the menu', () => {
    const fixture = getFixture({ syncedLeagueName: 'Puck Luck Dynasty' });
    const emit = vi.spyOn(fixture.point.componentInstance.manageSync, 'emit');

    const action = ngMocks
      .findAll('.menu-item')
      .find((item) => item.nativeElement.textContent.includes('Re-sync'))!;
    action.nativeElement.dispatchEvent(new Event('click', { bubbles: true }));

    expect(emit).toHaveBeenCalled();
  });

  it('hides the category-only ranking fields in a points league', () => {
    getFixture({ scoringType: 'points' });
    expect(ngMocks.findAll('#league-size-input')).toHaveLength(0);
    expect(ngMocks.findAll('#min-goalie-games-input')).toHaveLength(0);
  });

  it('does not carry the stat weights, which are set in the header row instead', () => {
    getFixture({ scoringType: 'points' });

    expect(ngMocks.findAll('.weight-list')).toHaveLength(0);
    expect(ngMocks.findAll('input[type="number"]')).toHaveLength(0);
  });

  it('explains the goalie minimum in a tip rather than a paragraph of the menu', () => {
    getFixture();

    expect(ngMocks.findAll('app-help-tip')).toHaveLength(1);
    // No prose under the fields: a note appears only once a synced league holds them.
    expect(ngMocks.findAll('.menu-note')).toHaveLength(0);
  });

  it('heads every section with the same class and sentence-cased text', () => {
    getFixture();

    // One class means one font treatment, and the uppercasing stays the stylesheet's business
    // rather than something each heading spells out for itself.
    const headings = ngMocks.findAll('.menu-title').map((h) => h.nativeElement.textContent.trim());
    expect(headings).toEqual(['League setup', 'Roster slots']);
  });

  describe('a number typed into the size or the goalie minimum', () => {
    const typing = (overrides: object = {}) => {
      const fixture = getFixture({ leagueSize: 12, minGoalieGames: 20, ...overrides });
      const field = (selector: string) => ngMocks.find(selector).nativeElement as HTMLInputElement;
      const type = (selector: string, text: string) => {
        field(selector).value = text;
        field(selector).dispatchEvent(new Event('input'));
        fixture.detectChanges();
        return field(selector);
      };
      const leave = (selector: string, how: 'blur' | 'enter' = 'blur') => {
        field(selector).dispatchEvent(
          how === 'blur' ? new Event('blur') : new KeyboardEvent('keydown', { key: 'Enter' }),
        );
        fixture.detectChanges();
        return field(selector);
      };
      return { component: fixture.point.componentInstance, type, leave };
    };

    it('writes nothing while what is typed is no number yet', () => {
      const { component, type } = typing();

      // A number field reports a "-" or "." typed first as no value at all, which is no size: it
      // was read as 0, clamped to 2 and written over what was being typed.
      expect(type('#league-size-input', '').value).toEqual('');
      expect(component.leagueSize()).toEqual(12);
      expect(type('#min-goalie-games-input', '').value).toEqual('');
      expect(component.minGoalieGames()).toEqual(20);
    });

    it('sets a size in range as typed, and keeps a number on its way to one as typed', () => {
      const { component, type } = typing();

      // The "1" of 14 is below the smallest league: it was held to 2 and written over the text,
      // so the "4" that followed made 24.
      expect(type('#league-size-input', '1').value).toEqual('1');
      expect(component.leagueSize()).toEqual(12);
      expect(type('#league-size-input', '14').value).toEqual('14');
      expect(component.leagueSize()).toEqual(14);

      // The "1" and "10" of 100 games are set as typed; the 100, past the season, waits.
      type('#min-goalie-games-input', '10');
      expect(component.minGoalieGames()).toEqual(10);
      expect(type('#min-goalie-games-input', '100').value).toEqual('100');
      expect(component.minGoalieGames()).toEqual(10);
    });

    it('holds what was typed to the range once the box is left, in the box as well', () => {
      const { component, type, leave } = typing();

      type('#league-size-input', '99');
      expect(leave('#league-size-input').value).toEqual('30');
      expect(component.leagueSize()).toEqual(30);

      type('#league-size-input', '1');
      expect(leave('#league-size-input', 'enter').value).toEqual('2');
      expect(component.leagueSize()).toEqual(2);

      type('#min-goalie-games-input', '-5');
      expect(leave('#min-goalie-games-input').value).toEqual('0');
      expect(component.minGoalieGames()).toEqual(0);
    });

    it('shows the size it holds again when the box is left with no number in it', () => {
      const { component, type, leave } = typing();

      type('#league-size-input', '');
      expect(leave('#league-size-input').value).toEqual('12');
      expect(component.leagueSize()).toEqual(12);
    });
  });

  it("holds the league's size and roster once it is imported, and leaves the goalie minimum", () => {
    getFixture({ syncedLeagueName: 'HHL' });

    expect(ngMocks.find('#league-size-input').nativeElement.disabled).toBe(true);
    expect(ngMocks.input(ngMocks.find('app-roster-slots-editor'), 'disabled')).toBe(true);
    expect(ngMocks.find('#min-goalie-games-input').nativeElement.disabled).toBe(false);
    expect(ngMocks.find('.menu-note').nativeElement.textContent).toContain('Set by HHL');
  });

  it('ignores a size typed while the league holds it', () => {
    const fixture = getFixture({ syncedLeagueName: 'HHL' });
    const component = fixture.point.componentInstance;
    const before = component.leagueSize();

    component.onLeagueSizeInput({ target: { value: '20' } } as unknown as Event);

    expect(component.leagueSize()).toEqual(before);
  });
});
