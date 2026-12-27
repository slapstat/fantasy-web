/**
 * What a press on a shared board asks for. Two of them take a copy and differ only in where it
 * lands; the third follows the board instead, and takes no copy at all.
 */
export type SharedAction = 'projection' | 'draft' | 'follow';

/** The press, as it is written down: which board, which button, and which version. */
interface StoredPress {
  readonly token: string;
  /** Older entries wrote this under the name `destination`, which is read back below. */
  readonly action: SharedAction;
  /** The board's stamp as the visitor saw it before leaving to sign up; absent from older entries. */
  readonly seenUpdatedAt?: string;
}

/** What a press picked back up asks for. */
export interface PendingPress {
  readonly action: SharedAction;
  readonly seenUpdatedAt?: string;
}

const KEY = 'shared_copy_intent';

/**
 * A press on a shared board that could not be acted on yet, held across the trip to the account
 * form and back. Free of any framework: Angular's `PendingCopyService` and React's shared board
 * keep it in the same place, so a press made in one app is picked up in the other.
 *
 * <p>It used to ride on the return URL as `?action=draft`, which made the press something a URL
 * could assert. Anyone who sent `/s/<token>?action=draft` to a signed-in reader had their account
 * take a copy of a board they had not asked for, and drop them into a draft against it: a link
 * that looked like "read this" behaved like "start a draft". Written down here instead, there is
 * no parameter to forward, and the press happens because somebody pressed a button in this tab.
 *
 * <p>Following is carried across sign-up on the same terms as a copy, and the stored press says
 * which of the two it was. It is the same trip for the same visitor, and honouring one button's
 * press but not the other's would be a difference nobody could see the reason for.
 *
 * <p>sessionStorage rather than a field, for the same reason AuthService keeps the return URL
 * there: the visitor leaves the app entirely (to Google and back, or through a page reload) and a
 * press held in memory would not survive it. It is per tab and dies with it, which is the right
 * lifetime for "what I was in the middle of".
 */
export class PendingPresses {
  private readonly session: Storage | null;

  /** @param session the tab's storage; null where there is none (a page prerendered at build time) */
  constructor(session: Storage | null) {
    this.session = session;
  }

  /**
   * @param seenUpdatedAt the board's stamp when the button was pressed. The trip to the account
   *     form can take minutes, and the copy made on return has to be of the board they pressed on.
   *     A follow carries none: it tracks the author from here on, so a board that moved in the
   *     meantime is still the board they asked to follow.
   */
  remember(token: string, action: SharedAction, seenUpdatedAt?: string): void {
    this.session?.setItem(
      KEY,
      JSON.stringify({ token, action, seenUpdatedAt } satisfies StoredPress),
    );
  }

  /**
   * The press, once, and only for the board it was made on. Taking it clears it: a copy is the
   * answer to one press, and a second board, or a second visit, is not that press.
   */
  take(token: string): PendingPress | null {
    const pending = this.peek(token);
    this.session?.removeItem(KEY);
    return pending;
  }

  /**
   * What {@link take} would hand back, left where it is: React reads it while rendering, which
   * may happen more than once, and takes it once the page is drawn.
   *
   * <p>The stored value is read back as warily as the URL parameter it replaces. It is a string
   * in the visitor's own browser, so nothing here is a trust boundary, but a shape this code does
   * not recognise should leave the board on screen rather than throw on the way to rendering it.
   */
  peek(token: string): PendingPress | null {
    const stored = this.session?.getItem(KEY);
    const pending = stored ? parse(stored) : null;
    if (pending?.token !== token) {
      return null;
    }
    return { action: pending.action, seenUpdatedAt: pending.seenUpdatedAt };
  }
}

function parse(stored: string): StoredPress | null {
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return null;
  }
  const { token, action, destination, seenUpdatedAt } = (value ?? {}) as Partial<StoredPress> & {
    // Written by the version of this file that knew only about copies. A visitor can be mid
    // sign-up while a release lands, and their press is worth more than one field's name.
    readonly destination?: unknown;
  };
  const press = action ?? destination;
  if (typeof token !== 'string' || !isSharedAction(press)) {
    return null;
  }
  // A stamp that is not a string is dropped rather than the press: the copy then takes the
  // board as it is, which is what every press did before stamps were written down.
  return {
    token,
    action: press,
    seenUpdatedAt: typeof seenUpdatedAt === 'string' ? seenUpdatedAt : undefined,
  };
}

function isSharedAction(value: unknown): value is SharedAction {
  return value === 'projection' || value === 'draft' || value === 'follow';
}
