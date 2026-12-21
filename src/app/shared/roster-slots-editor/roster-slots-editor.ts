import { Component, input, model } from '@angular/core';
import { RosterSlots } from '../../api/models/roster-slots';
import { settleWholeField, typedWhole, WholeRange } from '../whole-number-field';

const SLOT_COUNT: WholeRange = { min: 0, max: 50 };

/**
 * Editable grid of roster slot counts per position. Two-way bound via `rosterSlots`.
 * Reused by the projection settings (category leagues), the League setup menu and the draft setup.
 *
 * Deliberately unlabelled: each host heads it in its own idiom — an uppercase section heading in
 * the League setup popover, a setting name in the settings panel — and the draft setup already
 * labelled it itself, so a title of its own only ever collided with theirs.
 */
@Component({
  selector: 'app-roster-slots-editor',
  templateUrl: './roster-slots-editor.html',
  styleUrl: './roster-slots-editor.css',
})
export class RosterSlotsEditorComponent {
  readonly rosterSlots = model.required<RosterSlots>();
  /** Shown but not editable: the draft settings, while the league sets the roster. */
  readonly disabled = input<boolean>(false);

  protected readonly ROSTER_POSITIONS: { key: keyof RosterSlots; label: string }[] = [
    { key: 'c', label: 'C' },
    { key: 'lw', label: 'LW' },
    { key: 'rw', label: 'RW' },
    { key: 'w', label: 'W' },
    { key: 'f', label: 'F' },
    { key: 'd', label: 'D' },
    { key: 'util', label: 'Util' },
    { key: 'bn', label: 'BN' },
    { key: 'g', label: 'G' },
  ];

  /** A count as it is typed: set once it is one the box can keep, held to 0..50 when left. */
  onRosterSlotInput(position: keyof RosterSlots, event: Event): void {
    const count = typedWhole((event.target as HTMLInputElement).value, SLOT_COUNT);
    if (count !== null) {
      this.setCount(position, count);
    }
  }

  /** A count's box left, by a blur or by the Enter that closes the menu it may sit in. */
  onRosterSlotLeave(position: keyof RosterSlots, event: Event): void {
    const field = event.target as HTMLInputElement;
    const count = settleWholeField(field, SLOT_COUNT, this.rosterSlots()[position]);
    if (count !== null) {
      this.setCount(position, count);
    }
  }

  /** A new count, and only a new one: a box left as it was changes no roster. */
  private setCount(position: keyof RosterSlots, count: number): void {
    if (this.rosterSlots()[position] !== count) {
      this.rosterSlots.update((slots) => ({ ...slots, [position]: count }));
    }
  }
}
