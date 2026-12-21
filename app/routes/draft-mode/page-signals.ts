/**
 * Angular's component signals, for Draft Mode's page model (`draft-mode-page.ts`), whose methods
 * read what they have just set: `this.draft.set(next); this.save()` saves `next`, and a reply that
 * lands five seconds later reads the board as it is then. React state reads as it was when the
 * page last drew until it draws again, so each of these holds its value itself, is read by
 * calling it (`draft()`) as Angular's is, and tells the page to draw again when it changes
 * (`use-draft-mode.ts` subscribes). Writing the same value again changes nothing, as Angular's
 * `set` does.
 */
export interface Cell<T> {
  (): T;
  set(value: T): void;
  update(change: (value: T) => T): void;
  /** How many times the value has changed, which `linked` resets on. */
  readonly writes: number;
}

/** The signals of one page, and the count of their changes the page draws from. */
export class PageSignals {
  private version = 0;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Changes on every write, which is how React knows to draw the page again. */
  readonly snapshot = (): number => this.version;

  signal<T>(initial: T): Cell<T> {
    let value = initial;
    let writes = 0;
    const cell = (() => value) as Cell<T>;
    cell.set = (next: T) => {
      if (Object.is(next, value)) {
        return;
      }
      value = next;
      writes++;
      this.version++;
      for (const listener of [...this.listeners]) {
        listener();
      }
    };
    cell.update = (change) => cell.set(change(value));
    Object.defineProperty(cell, 'writes', { get: () => writes });
    return cell;
  }

  /**
   * Angular's `linkedSignal`: `computation()` until it is set, and again whenever one of
   * `sources` changes after that, as a linked signal whose source changed starts again from it.
   */
  linked<T>(sources: readonly Cell<unknown>[], computation: () => T): Cell<T> {
    const stamp = () => sources.map((source) => source.writes).join(',');
    const own = this.signal<{ readonly stamp: string; readonly value: T } | null>(null);
    const cell = (() => {
      const held = own();
      return held && held.stamp === stamp() ? held.value : computation();
    }) as Cell<T>;
    cell.set = (value: T) => own.set({ stamp: stamp(), value });
    cell.update = (change) => cell.set(change(cell()));
    Object.defineProperty(cell, 'writes', { get: () => own.writes });
    return cell;
  }
}

/**
 * Angular's `computed`, for the ones that cost something (the ranking, the tiers): worked out
 * again only when one of `inputs` is no longer the same object or value. The cheap ones are plain
 * functions of the signals.
 */
export function memo<A extends unknown[], R>(
  inputs: () => [...A],
  compute: (...args: A) => R,
): () => R {
  let last: { readonly args: readonly unknown[]; readonly result: R } | null = null;
  return () => {
    const args = inputs();
    if (last && last.args.every((arg, index) => Object.is(arg, args[index]))) {
      return last.result;
    }
    const result = compute(...args);
    last = { args, result };
    return result;
  };
}
