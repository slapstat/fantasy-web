import { type FocusEvent, type KeyboardEvent, type MouseEvent, useState } from 'react';
import {
  MAX_OPTIONS,
  nameMatches,
  type PickablePlayer,
} from '../../../src/app/shared/player-picker/player-filter';
import { useBoundValue } from '../bound-value';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import { Popover } from '../popover/popover';
import { Tooltip } from '../tooltip/tooltip';
import styles from './player-picker.module.css';

export {
  matchesPlayerFilter,
  nameMatches,
  type PickablePlayer,
} from '../../../src/app/shared/player-picker/player-filter';

const cx = moduleClasses(styles);

export interface PlayerPickerProps {
  readonly players: readonly PickablePlayer[];
  readonly inputId: string;
  /** A visible "Search" beside the box, where the page has always had one. */
  readonly showLabel?: boolean;
  readonly term: string;
  readonly onTermChange: (term: string) => void;
  readonly picked: readonly number[];
  readonly onPickedChange: (picked: readonly number[]) => void;
  /** Classes the page puts on the element, as Angular's templates put `class` on the host. */
  readonly className?: string;
}

/**
 * The tables' search box, with a list under it to tick players into the table one by one:
 * Angular's `<app-player-picker>`, on the same rules (`player-filter.ts`).
 *
 * Typing still narrows the table by name, as the box always has. Ticking a name in the list below
 * it is the other way in: the table then shows the ticked players and nobody else, so a handful
 * of players from anywhere in the pool can be set side by side. The other filters still apply on
 * top, as they do to a search.
 *
 * The highlighted option goes back to the top whenever the list is worked out afresh, as
 * Angular's `linkedSignal` puts it there: when the term changes, or `players` (by reference), or,
 * while nothing is typed, `picked`. So give it a `players` that keeps its identity between renders.
 */
export function PlayerPicker({
  players,
  inputId,
  showLabel = false,
  term,
  onTermChange,
  picked,
  onPickedChange,
  className,
}: PlayerPickerProps) {
  const box = useBoundValue<HTMLInputElement>(term);
  const [open, setOpen] = useState(false);

  const pickedIds = new Set(picked);

  /** The picked players in the order they were picked, less any the pool no longer holds. */
  const byId = new Map(players.map((player) => [player.id, player]));
  const pickedPlayers = picked
    .map((id) => byId.get(id))
    .filter((player): player is PickablePlayer => !!player);

  /**
   * The names under the box: those holding the typed term, or with nothing typed the players
   * already picked, so one can be unticked without remembering how he was found.
   */
  const typed = term.trim();
  const options: readonly PickablePlayer[] = !typed
    ? pickedPlayers
    : players
        .filter((player) => nameMatches(player.name, typed))
        .sort((first, second) => first.name.localeCompare(second.name))
        .slice(0, MAX_OPTIONS);

  /**
   * The option the arrow keys are on, back at the top whenever the list changes under it: on any
   * keystroke while something is typed, and with nothing typed only when the picks or the pool
   * do, as Angular's `options` hands back the same picked list for a box of spaces.
   */
  const source: readonly unknown[] = typed ? [term, players] : [UNTYPED, picked, players];
  const [highlight, setHighlight] = useState({ source, index: 0 });
  let active = highlight.index;
  if (!sameSource(highlight.source, source)) {
    setHighlight({ source, index: 0 });
    active = 0;
  }
  const setActive = (index: number) => setHighlight({ source, index });

  const listId = `${inputId}-options`;
  const expanded = open && (options.length > 0 || term.trim() !== '');
  const optionId = (player: PickablePlayer) => `${inputId}-option-${player.id}`;
  const activeOption = options[active];
  const activeOptionId = expanded && activeOption ? optionId(activeOption) : undefined;

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = options.length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) {
          setOpen(true);
        } else if (count) {
          setActive((active + 1) % count);
        }
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (count) {
          setActive((active - 1 + count) % count);
        }
        break;
      case 'Enter': {
        const option = options[active];
        if (expanded && option) {
          event.preventDefault();
          toggle(option.id);
        }
        break;
      }
      case 'Escape':
        // A first Escape closes the list; the browser's own, which empties a search box, is left
        // for the second.
        if (expanded) {
          event.preventDefault();
          close();
        }
        break;
    }
  };

  const toggle = (playerId: number) => {
    onPickedChange(
      picked.includes(playerId) ? picked.filter((id) => id !== playerId) : [...picked, playerId],
    );
    // The typed name stays, since a few letters can find several players worth ticking, but it is
    // selected, so typing the next name replaces it rather than running on from it.
    box.current?.focus();
    box.current?.select();
  };

  /**
   * Takes one player out from the list behind the count. The list stays open, since the next
   * press is as likely another removal, and focus moves to the row that took this one's place
   * rather than fall to the top of the page with the button it was on.
   */
  const remove = (playerId: number, event: MouseEvent<HTMLElement>) => {
    const row = event.currentTarget.closest('li');
    const next = (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector('button');
    onPickedChange(picked.filter((id) => id !== playerId));
    if (next) {
      next.focus();
    } else {
      // The last one out takes the pill and its list with it, so the box is what is left to hold
      // the focus.
      box.current?.focus();
    }
  };

  const clear = () => {
    onPickedChange([]);
    setOpen(false);
  };

  /** Closes the list once focus leaves the box and the list together, and not before. */
  const onFocusOut = (event: FocusEvent<HTMLElement>) => {
    const host = event.currentTarget;
    // React hands on a focus leaving the list behind the count, which is drawn elsewhere in the
    // page; Angular's host never hears of it.
    if (!host.contains(event.target)) {
      return;
    }
    const next = event.relatedTarget as Node | null;
    if (!next || !host.contains(next)) {
      close();
    }
  };

  /**
   * While players are picked the typed name was only ever a way to find one, and it narrows
   * nothing, so it goes with the list rather than sit in the box looking like a filter.
   */
  const close = () => {
    setOpen(false);
    if (picked.length) {
      onTermChange('');
    }
  };

  const count = picked.length;

  return (
    <app-player-picker
      className={className ? `${styles['host']} ${className}` : styles['host']}
      onBlur={onFocusOut}
    >
      {showLabel && <label htmlFor={inputId}>Search</label>}
      <div className={cx('box')}>
        <input
          ref={box}
          id={inputId}
          type="search"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-label={showLabel ? undefined : 'Search player'}
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={activeOptionId}
          // Once someone is picked, the box is for finding the next one.
          placeholder={picked.length ? 'Add player…' : 'Search player…'}
          onInput={(event) => {
            onTermChange(event.currentTarget.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {expanded && (
          /* Pressing an option must not take focus off the box first, or the list would close
             under the click and the box lose the caret the next name is typed at. */
          <ul
            className={cx('options')}
            role="listbox"
            aria-multiselectable="true"
            aria-label="Players"
            id={listId}
            onMouseDown={(event) => event.preventDefault()}
          >
            {options.map((player, index) => (
              <li
                key={player.id}
                role="option"
                id={optionId(player)}
                aria-selected={pickedIds.has(player.id)}
                // No class attribute at all when inactive, as Angular's `[class.active]` leaves it.
                className={cx(index === active && 'active') || undefined}
                onClick={() => toggle(player.id)}
                onMouseEnter={() => setActive(index)}
              >
                <span className={cx('name')}>{player.name}</span>
                {player.teamAbbrev && <span className={cx('team')}>{player.teamAbbrev}</span>}
                <span className={cx('check')} aria-hidden="true">
                  {pickedIds.has(player.id) && <Icon name="check" size={14} />}
                </span>
              </li>
            ))}
            {options.length === 0 && (
              <li className={cx('none')} role="presentation">
                No players found
              </li>
            )}
          </ul>
        )}
      </div>
      {count > 0 && (
        /* Two buttons in one pill: the count opens the list of who is picked, so one player can be
           taken out without losing the rest, and the cross is still the one press that clears
           them. */
        <span className={cx('picked')}>
          <Popover
            align="start"
            trigger={
              <Tooltip text="Edit player filter">
                <button type="button" className={cx('picked-count')}>
                  {count} {count === 1 ? 'player' : 'players'}
                  <Icon name="chevron-down" size={14} />
                </button>
              </Tooltip>
            }
          >
            <div className={cx('picked-list')}>
              <p className={cx('picked-heading')}>Showing only</p>
              <ul>
                {pickedPlayers.map((player) => (
                  <li key={player.id}>
                    <span className={cx('name')}>{player.name}</span>
                    {player.teamAbbrev && <span className={cx('team')}>{player.teamAbbrev}</span>}
                    <button
                      type="button"
                      className={cx('remove')}
                      aria-label={'Remove ' + player.name}
                      onClick={(event) => remove(player.id, event)}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </Popover>
          <Tooltip text="Show all players again">
            <button
              type="button"
              className={cx('picked-clear')}
              onClick={clear}
              aria-label={'Clear ' + count + (count === 1 ? ' picked player' : ' picked players')}
            >
              <Icon name="close" size={14} />
            </button>
          </Tooltip>
        </span>
      )}
    </app-player-picker>
  );
}

/** Whether the list was worked out from the same values, as a computed signal would see it. */
/** Marks the highlight's source while nothing is typed, apart from any typed term. */
const UNTYPED = Symbol('untyped');

function sameSource(previous: readonly unknown[], next: readonly unknown[]): boolean {
  return previous.length === next.length && previous.every((value, i) => Object.is(value, next[i]));
}
