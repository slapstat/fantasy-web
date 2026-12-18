import { type ReactNode, useId } from 'react';
import { createPortal } from 'react-dom';
import { useHydrated } from '../defer';

/** The one element every description is written into, at the end of the page, as CDK's. */
const CONTAINER_ID = 'cdk-describedby-message-container';

function container(): HTMLElement {
  const existing = document.getElementById(CONTAINER_ID);
  if (existing) {
    return existing;
  }
  const created = document.createElement('div');
  created.id = CONTAINER_ID;
  created.setAttribute('role', 'region');
  created.setAttribute('aria-hidden', 'true');
  created.hidden = true;
  document.body.append(created);
  return created;
}

export interface Description {
  /** For the element's `aria-describedby`; undefined while there is nothing to say. */
  readonly id: string | undefined;
  /** The description itself, to render anywhere: it is drawn into the container. */
  readonly element: ReactNode;
}

/**
 * Describes an element for a screen reader by a hidden element at the end of the page, as CDK's
 * `AriaDescriber` does for Angular's tooltip: nothing is added beside the element itself, so the
 * page's own boxes and sibling selectors are as Angular's. Written once the page runs (a
 * prerendered page has no description until then, as Angular's has none before it starts).
 */
export function useDescription(text: string | null): Description {
  const id = useId();
  const hydrated = useHydrated();
  if (!hydrated || text === null) {
    return { id: undefined, element: null };
  }
  return { id, element: createPortal(<div id={id}>{text}</div>, container()) };
}
