import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import {
  settleWholeField,
  typedWhole,
  type WholeRange,
} from '../../../src/app/shared/whole-number-field';
import { useBoundValue } from '../bound-value';
import { moduleClasses } from '../class-names';
import { useLinkedState } from '../linked-state';
import styles from './roster-slots-editor.module.css';

const cx = moduleClasses(styles);

const SLOT_COUNT: WholeRange = { min: 0, max: 50 };

const ROSTER_POSITIONS: readonly { readonly key: keyof RosterSlots; readonly label: string }[] = [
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

export interface RosterSlotsEditorProps {
  readonly rosterSlots: RosterSlots;
  readonly onRosterSlotsChange?: (rosterSlots: RosterSlots) => void;
  /** Shown but not editable: the draft settings, while the league sets the roster. */
  readonly disabled?: boolean;
}

/**
 * Editable grid of roster slot counts per position: Angular's `<app-roster-slots-editor>`, whose
 * comment says why it carries no title of its own. Angular's two-way `rosterSlots` is the value
 * and `onRosterSlotsChange`: the caller's value, until the grid sets its own and says so.
 */
export function RosterSlotsEditor({
  rosterSlots: rosterSlotsInput,
  onRosterSlotsChange,
  disabled = false,
}: RosterSlotsEditorProps) {
  const [rosterSlots, setOwnRosterSlots] = useLinkedState(
    [rosterSlotsInput],
    () => rosterSlotsInput,
  );

  /** A new count, and only a new one: a box left as it was changes no roster. */
  function setCount(position: keyof RosterSlots, count: number): void {
    if (rosterSlots[position] !== count) {
      const next = { ...rosterSlots, [position]: count };
      setOwnRosterSlots(next);
      onRosterSlotsChange?.(next);
    }
  }

  /** A count as it is typed: set once it is one the box can keep, held to 0..50 when left. */
  function onRosterSlotInput(position: keyof RosterSlots, value: string): void {
    const count = typedWhole(value, SLOT_COUNT);
    if (count !== null) {
      setCount(position, count);
    }
  }

  /** A count's box left, by a blur or by the Enter that closes the menu it may sit in. */
  function onRosterSlotLeave(position: keyof RosterSlots, field: HTMLInputElement): void {
    const count = settleWholeField(field, SLOT_COUNT, rosterSlots[position]);
    if (count !== null) {
      setCount(position, count);
    }
  }

  return (
    <app-roster-slots-editor className={styles['host']}>
      <div className={cx('roster-grid')}>
        {ROSTER_POSITIONS.map((slot) => (
          <label key={slot.key} className={cx('roster-slot')}>
            <span className={cx('roster-slot-label')}>{slot.label}</span>
            <SlotInput
              count={rosterSlots[slot.key]}
              disabled={disabled}
              onInput={(value) => onRosterSlotInput(slot.key, value)}
              onLeave={(field) => onRosterSlotLeave(slot.key, field)}
            />
          </label>
        ))}
      </div>
    </app-roster-slots-editor>
  );
}

/** One position's count, as Angular's `[value]` binding writes it, and its `(blur)` and Enter. */
function SlotInput({
  count,
  disabled,
  onInput,
  onLeave,
}: {
  readonly count: number;
  readonly disabled: boolean;
  readonly onInput: (value: string) => void;
  readonly onLeave: (field: HTMLInputElement) => void;
}) {
  const field = useBoundValue<HTMLInputElement>(count);
  return (
    <input
      ref={field}
      type="number"
      min="0"
      max="50"
      disabled={disabled}
      onInput={(event) => onInput(event.currentTarget.value)}
      onBlur={(event) => onLeave(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          onLeave(event.currentTarget);
        }
      }}
    />
  );
}
