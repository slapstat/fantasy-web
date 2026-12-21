import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import type { RefObject } from 'react';
import type { TooltipText } from './tooltip';
import styles from './tooltip.module.css';

/**
 * Where the bubble goes, as CDK's positions for Angular's `appTooltip` have it: centred above the
 * trigger, 8px off it; below it where there is no room above; nudged along the window's edge to
 * stay in it (CDK's `withPush`).
 */
const COLLISIONS = { side: 'flip', align: 'shift', fallbackAxisSide: 'none' } as const;

/**
 * The bubble, on Base UI's Tooltip, which `tooltip.tsx` loads with the first tooltip drawn: open
 * while it is drawn, and only positioned by Base UI, since when it shows and goes is the
 * directive's (`tooltip.tsx`), not Base UI's. The bubble takes the pointer, as CDK's pane does:
 * a press on it lands on it, not on whatever is under it.
 */
export function TooltipBubble({
  anchor,
  text,
}: {
  /** The trigger, read by Base UI as it places the bubble. */
  readonly anchor: RefObject<HTMLElement | null>;
  readonly text: TooltipText;
}) {
  return (
    <BaseTooltip.Root
      open
      // When it shows and goes is the directive's. Escape especially: Base UI's would swallow it
      // (`preventDefault`, `stopPropagation`) while a tip shows, and a dialog behind the trigger
      // must still hear it.
      onOpenChange={(_open, details) => {
        details.cancel();
        details.allowPropagation();
      }}
    >
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner
          className={styles['positioner']}
          anchor={anchor}
          side="top"
          sideOffset={8}
          collisionAvoidance={COLLISIONS}
          collisionPadding={0}
        >
          <BaseTooltip.Popup className={styles['tooltip']} role="tooltip">
            {typeof text === 'string' ? (
              text
            ) : (
              <ul>
                {text.map((item, index) => (
                  // The items are sentences in a fixed order, and may repeat.
                  <li key={index}>{item}</li>
                ))}
              </ul>
            )}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
