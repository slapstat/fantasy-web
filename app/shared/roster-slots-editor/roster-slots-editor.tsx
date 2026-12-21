import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import { useBoundValue } from '../bound-value';
import { moduleClasses } from '../class-names';
import { useLinkedState } from '../linked-state';
import styles from './roster-slots-editor.module.css';

const cx = moduleClasses(styles);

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

  function onRosterSlotInput(position: keyof RosterSlots, value: string): void {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(50, Math.max(0, Math.round(parsed)));
      const next = { ...rosterSlots, [position]: clamped };
      setOwnRosterSlots(next);
      onRosterSlotsChange?.(next);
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
            />
          </label>
        ))}
      </div>
    </app-roster-slots-editor>
  );
}

/** One position's count, as Angular's `[value]` binding writes it. */
function SlotInput({
  count,
  disabled,
  onInput,
}: {
  readonly count: number;
  readonly disabled: boolean;
  readonly onInput: (value: string) => void;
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
    />
  );
}
