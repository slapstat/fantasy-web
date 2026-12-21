import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { beforeEach, describe, expect, it } from 'vitest';
import { RosterSlotsEditorComponent } from './roster-slots-editor';
import { RosterSlots } from '../../api/models/roster-slots';

describe('RosterSlotsEditorComponent', () => {
  const DEFAULT_SLOTS: RosterSlots = { c: 2, lw: 2, rw: 2, w: 0, f: 0, d: 4, util: 0, bn: 4, g: 2 };

  beforeEach(() => MockBuilder(RosterSlotsEditorComponent));

  const getComponent = (rosterSlots: RosterSlots = DEFAULT_SLOTS) =>
    MockRender(RosterSlotsEditorComponent, { rosterSlots }).point.componentInstance;

  const inputEvent = (value: string) => ({ target: { value } }) as unknown as Event;

  it('updates a single roster slot as it is typed', () => {
    const component = getComponent();

    component.onRosterSlotInput('d', inputEvent('6'));
    expect(component.rosterSlots().d).toEqual(6);
    expect(component.rosterSlots().c).toEqual(2);
  });

  it('ignores non-numeric input', () => {
    const component = getComponent();

    component.onRosterSlotInput('c', inputEvent('abc'));
    expect(component.rosterSlots().c).toEqual(2);
    // What a number field reports for a "-" typed first: no count, where it was read as 0.
    component.onRosterSlotInput('c', inputEvent(''));
    expect(component.rosterSlots().c).toEqual(2);
  });

  it('keeps a count past 50 as typed, and holds it to 0..50 once its box is left', () => {
    const fixture = MockRender(RosterSlotsEditorComponent, { rosterSlots: DEFAULT_SLOTS });
    const component = fixture.point.componentInstance;
    const bench = ngMocks.findAll('.roster-slot input')[7].nativeElement as HTMLInputElement;
    const type = (text: string) => {
      bench.value = text;
      bench.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    // The "6" of 60 is set as typed; the 60 waits, where it was held to 50 over the text.
    type('6');
    expect(component.rosterSlots().bn).toEqual(6);
    type('60');
    expect(bench.value).toEqual('60');
    expect(component.rosterSlots().bn).toEqual(6);

    bench.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(bench.value).toEqual('50');
    expect(component.rosterSlots().bn).toEqual(50);

    type('-3');
    bench.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(bench.value).toEqual('0');
    expect(component.rosterSlots().bn).toEqual(0);
  });

  it('renders a slot input per position, the wing and forward flex after the named forwards', () => {
    getComponent();

    expect(
      ngMocks.findAll('.roster-slot-label').map((label) => label.nativeElement.textContent.trim()),
    ).toEqual(['C', 'LW', 'RW', 'W', 'F', 'D', 'Util', 'BN', 'G']);
  });

  it('edits the forward flex slots like any other', () => {
    const component = getComponent();

    component.onRosterSlotInput('f', inputEvent('9'));
    component.onRosterSlotInput('w', inputEvent('3'));

    expect(component.rosterSlots().f).toEqual(9);
    expect(component.rosterSlots().w).toEqual(3);
  });
});
