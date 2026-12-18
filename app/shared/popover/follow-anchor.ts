/**
 * Keeps an open overlay on the element it hangs from, and says when that element is gone: Angular's
 * `shared/popover/follow-anchor.ts`, whose comment tells why (a panel found well away from its
 * button, a panel held on screen with nothing to point at).
 *
 * Each frame while the overlay is open this reads where the anchor is, and calls `moved` when it
 * moved; one rectangle a frame, only while something is open. Base UI repositions its own
 * overlays as their anchor moves, so the popover and the tooltip need only `gone`: called once
 * when the anchor leaves the document, is hidden, or is out of the window altogether, so the
 * overlay's owner closes it through its own path and its open state (an `aria-expanded`) never
 * disagrees with what is on screen.
 *
 * The returned function stops it, as the overlay closing does in Angular.
 */
export function followAnchor(
  anchor: HTMLElement,
  gone: () => void,
  moved: () => void = () => undefined,
): () => void {
  let frame: number | null = null;
  let last: DOMRect | null = null;
  let stopped = false;

  const stop = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    if (frame !== null) {
      cancelAnimationFrame(frame);
    }
  };

  const check = () => {
    frame = null;
    if (stopped) {
      return;
    }
    if (anchorGone(anchor)) {
      stop();
      gone();
      return;
    }
    const rect = anchor.getBoundingClientRect();
    if (last && !sameBox(last, rect)) {
      moved();
    }
    last = rect;
    frame = requestAnimationFrame(check);
  };

  if (typeof requestAnimationFrame === 'function') {
    frame = requestAnimationFrame(check);
  }
  return stop;
}

/** Out of the document, hidden, or scrolled wholly out of the window. */
function anchorGone(anchor: HTMLElement): boolean {
  if (!anchor.isConnected || anchor.checkVisibility?.() === false) {
    return true;
  }
  const rect = anchor.getBoundingClientRect();
  return (
    rect.bottom < 0 ||
    rect.right < 0 ||
    rect.top > window.innerHeight ||
    rect.left > window.innerWidth
  );
}

function sameBox(a: DOMRect, b: DOMRect): boolean {
  return a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;
}
