/** The one element every description is written into, at the end of the page, as CDK's. */
const CONTAINER_ID = 'cdk-describedby-message-container';

/** The prefix of a message's id: one element per message, as CDK's `cdk-describedby-message-…`. */
const MESSAGE_ID_PREFIX = 'describedby-message-';

/** A message written into the container, and how many elements it describes. */
interface Message {
  readonly element: HTMLElement;
  uses: number;
}

/** Every message on the page, by its text: one element each, however many elements it describes. */
const messages = new Map<string, Message>();
let nextId = 0;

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

/**
 * Describes `element` by `text` for a screen reader, as CDK's `AriaDescriber` does for Angular's
 * tooltip: by a hidden element at the end of the page, one per message, which every element with
 * that text shares, its id added to the element's `aria-describedby` after any ids of its own.
 * Nothing is added beside the element itself, so the page's own boxes and sibling selectors are
 * as Angular's. Returns what undoes it: the id taken off again, and the message removed once it
 * describes nothing.
 *
 * Written straight into the document, not rendered: a description per tooltip, drawn by React,
 * cost each tooltip a portal and a second render on its way in, which a list of a thousand rows
 * with eight tips each paid on every filter.
 */
export function describe(element: HTMLElement, text: string): () => void {
  let message = messages.get(text);
  if (!message) {
    const written = document.createElement('div');
    written.id = MESSAGE_ID_PREFIX + nextId++;
    written.textContent = text;
    container().append(written);
    message = { element: written, uses: 0 };
    messages.set(text, message);
  }
  message.uses++;
  const { id } = message.element;
  const held = message;
  setReferences(element, [...references(element), id]);
  return () => {
    setReferences(
      element,
      references(element).filter((reference) => reference !== id),
    );
    held.uses--;
    if (held.uses === 0 && messages.get(text) === held) {
      held.element.remove();
      messages.delete(text);
    }
  };
}

function references(element: HTMLElement): string[] {
  return (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
}

function setReferences(element: HTMLElement, ids: readonly string[]): void {
  if (ids.length) {
    element.setAttribute('aria-describedby', ids.join(' '));
  } else {
    element.removeAttribute('aria-describedby');
  }
}
