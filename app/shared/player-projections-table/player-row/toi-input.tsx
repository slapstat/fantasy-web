import { memo } from 'react';
import { formatToi } from '../../../../src/app/pipes/format-toi';
import { useBoundValue } from '../../bound-value';
import { moduleClasses } from '../../class-names';
import { Tooltip } from '../../tooltip/tooltip';
// Angular's toi-input has no stylesheet of its own: its `styleUrl` is the stat cell's.
import styles from './stat-input.module.css';

const cx = moduleClasses(styles);

export interface ToiInputProps {
  /** Time on ice in seconds, shown as `m:ss`. */
  readonly toiInSeconds: number;
  readonly warning?: string | null;
  /** The field's own `input` event, as Angular's `toiInput` output hands it on. */
  readonly onToiInput?: (event: Event) => void;
  /** The field's own `keydown` event, as Angular's `toiKeydown` output hands it on. */
  readonly onToiKeydown?: (event: KeyboardEvent) => void;
}

/**
 * A time-on-ice cell: Angular's `<app-toi-input>`. The field is written as `m:ss` whenever the
 * time it is given changes (Angular's `[value]` binding, `useBoundValue`), is left with what was
 * typed in between, and goes back to the stored time when it loses the focus. What is typed is
 * read by whoever handles `onToiInput`, off the event's field.
 */
export const ToiInput = memo(function ToiInput({
  toiInSeconds,
  warning = null,
  onToiInput,
  onToiKeydown,
}: ToiInputProps) {
  const formattedValue = formatToi(toiInSeconds);
  const field = useBoundValue<HTMLInputElement>(formattedValue);
  return (
    <app-toi-input>
      <Tooltip text={warning}>
        <input
          ref={field}
          type="text"
          className={cx('stat-input', !!warning && 'has-warning')}
          onInput={(event) => onToiInput?.(event.nativeEvent)}
          onKeyDown={(event) => onToiKeydown?.(event.nativeEvent)}
          onBlur={(event) => {
            event.currentTarget.value = formattedValue;
          }}
        />
      </Tooltip>
    </app-toi-input>
  );
});
