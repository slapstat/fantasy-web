import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { type ReactElement, useId } from 'react';
import styles from './tooltip.module.css';

/** A tooltip's content: one sentence, or a list when it explains several things side by side. */
export type TooltipText = string | readonly string[];

/**
 * Where the bubble goes, as Angular's `appTooltip` places it: centred above the trigger, below it
 * where there is no room above, nudged along the edge to stay in the window.
 */
const COLLISIONS = { side: 'flip', align: 'shift', fallbackAxisSide: 'none' } as const;

export interface TooltipProps {
  readonly text: TooltipText | null;
  /**
   * Whether activating the trigger dismisses the bubble. It should: a tap synthesises a hover but
   * never a leave, so on a phone a tooltip opened by tapping a button stays painted over whatever
   * that button just opened. Off for a trigger where the tap is what opens the tooltip.
   */
  readonly dismissOnClick?: boolean;
  /** The element the tip explains, which gets the hover, the focus and the description. */
  readonly children: ReactElement;
}

/**
 * A short explanation on hover or focus: Angular's `[appTooltip]`, on Base UI's Tooltip. It shows
 * at once (no delay), hides when the pointer or focus leaves, and the trigger is described by the
 * text for a screen reader, as CDK's `AriaDescriber` does, whether the bubble shows or not.
 */
export function Tooltip({ text, dismissOnClick = true, children }: TooltipProps) {
  const descriptionId = useId();
  const plain = plainText(text);
  return (
    // Disabled rather than left out while there is no text, so the trigger stays the same element.
    <BaseTooltip.Root disableHoverablePopup disabled={plain === null}>
      <BaseTooltip.Trigger
        delay={0}
        closeDelay={0}
        closeOnClick={dismissOnClick}
        render={children}
        aria-describedby={plain === null ? undefined : descriptionId}
      />
      {plain !== null && (
        <span id={descriptionId} hidden>
          {plain}
        </span>
      )}
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner
          className={styles['positioner']}
          side="top"
          sideOffset={8}
          collisionAvoidance={COLLISIONS}
          collisionPadding={0}
        >
          <BaseTooltip.Popup className={styles['tooltip']} role="tooltip">
            {typeof text === 'string' || text === null ? (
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

/** The tip as one line: what a screen reader announces, and empty when there is nothing to show. */
function plainText(text: TooltipText | null): string | null {
  const flat = typeof text === 'string' ? text : (text ?? []).join(' ');
  return flat || null;
}
