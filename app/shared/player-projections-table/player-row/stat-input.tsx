import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { DecimalStatKey } from '../../../../src/app/draft-projection/projection-settings-section/model';
import type { StatKey } from '../../../../src/app/models/stat-key.model';
import { StatInfo } from '../../../../src/app/services/stat-info';
import { parseDecimalInput, steppedDecimalInput } from '../../../../src/app/shared/decimal-input';
import { moduleClasses } from '../../class-names';
import { Tooltip } from '../../tooltip/tooltip';
import styles from './stat-input.module.css';
import { ToiInput } from './toi-input';

const cx = moduleClasses(styles);

const statInfo = new StatInfo();

/** A stat that is not his kind: the dash the planner, Draft Mode and Who's Hot draw too. */
const NOT_APPLICABLE = '—';

/**
 * A stat typed into a cell, as Angular's `statInput` output has it. `event` is the field's own
 * DOM event (`input`, or the `keydown` of an arrow that stepped it), whose `target` is the field:
 * the table reads what was typed from there.
 */
export interface StatInputEvent {
  readonly playerId: number;
  readonly key: StatKey;
  readonly event: Event;
}

/** A key pressed in a time-on-ice field, as Angular's `toiKeydown` output has it. */
export interface ToiKeydownEvent {
  readonly playerId: number;
  readonly event: KeyboardEvent;
}

export interface StatInputProps {
  readonly isStatApplicable: boolean;
  readonly playerId: number;
  /** Angular's `key` input, renamed: React keeps `key` for itself. */
  readonly statKey: StatKey;
  readonly value: number;
  readonly decimalSettings: Record<DecimalStatKey, number>;
  readonly warning?: string | null;
  /**
   * The shared page reuses this cell so a published projection looks like the table it came
   * from; it just has nothing to edit.
   */
  readonly readonly?: boolean;
  readonly onStatInput?: (change: StatInputEvent) => void;
  readonly onToiKeydown?: (keydown: ToiKeydownEvent) => void;
}

/**
 * One stat of a row: Angular's `<app-stat-input>`. A field for a stat the player can have, a time
 * on ice as `m:ss` (`ToiInput`), the value as text on a read-only table, or a dash for a stat that
 * is not his kind.
 */
export const StatInput = memo(function StatInput({
  isStatApplicable,
  playerId,
  statKey,
  value,
  decimalSettings,
  warning = null,
  readonly = false,
  onStatInput,
  onToiKeydown,
}: StatInputProps) {
  // Angular's `isFocused` signal lives on the component, not on the field, so it is kept here.
  const [focused, setFocused] = useState(false);
  const emitInput = useCallback(
    (event: Event) => onStatInput?.({ playerId, key: statKey, event }),
    [onStatInput, playerId, statKey],
  );
  const emitToiKeydown = useCallback(
    (event: KeyboardEvent) => onToiKeydown?.({ playerId, event }),
    [onToiKeydown, playerId],
  );

  const isToi = statInfo.isToiStat(statKey);
  // Worked out only where a branch reads it, as Angular's computeds are: a stat that is not his
  // kind has no value at all (a goalie's line holds no goals), and `toFixed` of it would throw.
  const decimals = () => decimalSettings[statKey as DecimalStatKey] ?? 0;
  const formattedValue = () => value.toFixed(decimals());

  let content: ReactNode;
  if (!isStatApplicable) {
    content = <span className={cx('stat-placeholder')}>{NOT_APPLICABLE}</span>;
  } else if (readonly) {
    content = (
      <span className={cx('stat-readonly')}>{isToi ? formattedToi(value) : formattedValue()}</span>
    );
  } else if (isToi) {
    content = (
      <ToiInput
        toiInSeconds={value}
        warning={warning}
        onToiInput={emitInput}
        onToiKeydown={emitToiKeydown}
      />
    );
  } else {
    content = (
      <StatField
        value={value}
        formatted={formattedValue()}
        stepSize={Number(`1e-${decimals()}`)}
        focused={focused}
        onFocusedChange={setFocused}
        warning={warning}
        onInput={emitInput}
      />
    );
  }
  return <app-stat-input>{content}</app-stat-input>;
});

/** Time on ice is stored in seconds; read-only cells show it the way the editor's input does. */
function formattedToi(value: number): string {
  const seconds = Math.max(0, Math.round(value));
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}

interface StatFieldProps {
  readonly value: number;
  /**
   * A column set to N decimals shows N decimals, trailing zeros included — 272 at 3 decimals
   * reads `272.000`, the way the setting says it should. The padding stays on while the cell has
   * focus, so clicking into a value doesn't make its decimals disappear.
   */
  readonly formatted: string;
  /**
   * The arrow keys move by the smallest amount the column can show — a column set to one decimal
   * steps 369.0 to 369.1, not to 370.
   */
  readonly stepSize: number;
  readonly focused: boolean;
  readonly onFocusedChange: Dispatch<SetStateAction<boolean>>;
  readonly warning: string | null;
  readonly onInput: (event: Event) => void;
}

/**
 * The field of a stat that can be typed into. Its own component so that its layout effect runs as
 * the field appears, as Angular's effect reruns when its `viewChild` does.
 */
function StatField({
  value,
  formatted,
  stepSize,
  focused,
  onFocusedChange,
  warning,
  onInput,
}: StatFieldProps) {
  const field = useRef<HTMLInputElement>(null);
  // Angular's effect, over the same inputs: the field, the formatted value, the focus and the value.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) {
      return;
    }
    // A field that is being typed in owns its own text: pushing `369.0` back over a half-typed
    // `369` would move the caret past what was just entered. So while it holds the number that
    // is stored — padding and all the ways of writing it aside — it is left alone, and only an
    // entry the table rounded or clamped to something else is corrected. Blur re-pads it.
    if (focused && parseDecimalInput(element.value) === value) {
      return;
    }
    element.value = formatted;
  }, [formatted, focused, value]);

  return (
    // The value is written by the component, not bound here: a field being typed in keeps its
    // own text, so the padding can't fight the caret.
    //
    // A text field, not a number field: the browser writes a number field in the machine's
    // locale, so a cell set to one decimal read `36,5` on a Swedish computer. The table clamps
    // and rounds what is typed anyway, so what the field gives up is only its arrow keys.
    <Tooltip text={warning}>
      <input
        ref={field}
        type="text"
        inputMode="decimal"
        className={cx('stat-input', !!warning && 'has-warning')}
        onInput={(event) => onInput(event.nativeEvent)}
        // A text field does not step itself, so the arrow keys are handled here: the field is
        // written first and then reported, so the table reads the stepped value off it like any
        // other edit.
        onKeyDown={(event) => {
          const input = event.currentTarget;
          const stepped = steppedDecimalInput(input.value, event.key, stepSize);
          if (stepped === null) {
            return;
          }
          // The arrow would otherwise jump the caret to the end of the text it just changed.
          event.preventDefault();
          input.value = `${stepped}`;
          onInput(event.nativeEvent);
        }}
        onFocus={() => onFocusedChange(true)}
        onBlur={() => onFocusedChange(false)}
      />
    </Tooltip>
  );
}
