import { act, fireEvent, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type Ref, useImperativeHandle, useState } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPopovers } from '../popover/popover';
import {
  matchesPlayerFilter,
  nameMatches,
  type PickablePlayer,
  PlayerPicker,
} from './player-picker';

// Angular's player-picker.spec.ts, case for case.

const POOL: PickablePlayer[] = [
  { id: 1, name: 'Sidney Crosby', teamAbbrev: 'PIT' },
  { id: 2, name: 'Cale Makar', teamAbbrev: 'COL' },
  { id: 3, name: 'Alex Tóth', teamAbbrev: null },
  { id: 4, name: 'Alexander Ovechkin', teamAbbrev: 'WSH' },
];

/** The page around the picker, as Angular's spec hosts it: both models bound two ways. */
interface HostHandle {
  readonly term: string;
  readonly picked: readonly number[];
  setPicked(picked: readonly number[]): void;
}

function Host({ ref }: { readonly ref: Ref<HostHandle> }) {
  const [term, setTerm] = useState('');
  const [picked, setPicked] = useState<readonly number[]>([]);
  useImperativeHandle(ref, () => ({ term, picked, setPicked }), [term, picked]);
  return (
    <>
      <PlayerPicker
        inputId="search"
        players={POOL}
        term={term}
        onTermChange={setTerm}
        picked={picked}
        onPickedChange={setPicked}
      />
      <button id="elsewhere">elsewhere</button>
    </>
  );
}

describe('nameMatches', () => {
  it('ignores case and accents', () => {
    expect(nameMatches('Alex Tóth', 'TOTH')).toBe(true);
    expect(nameMatches('Tim Stützle', 'stutz')).toBe(true);
  });

  it('matches everyone on an empty term', () => {
    expect(nameMatches('Cale Makar', '  ')).toBe(true);
  });
});

describe('matchesPlayerFilter', () => {
  it('filters by the term while nobody is picked', () => {
    expect(matchesPlayerFilter(1, 'Sidney Crosby', 'cros', new Set())).toBe(true);
    expect(matchesPlayerFilter(2, 'Cale Makar', 'cros', new Set())).toBe(false);
  });

  it('keeps only the picked players once any are, whatever is typed', () => {
    const picked = new Set([2]);
    expect(matchesPlayerFilter(2, 'Cale Makar', 'cros', picked)).toBe(true);
    expect(matchesPlayerFilter(1, 'Sidney Crosby', 'cros', picked)).toBe(false);
  });
});

describe('PlayerPicker', () => {
  /** What the page holds, as Angular's spec reads `host.term()` and `host.picked()`. */
  let host: () => HostHandle;

  beforeAll(async () => {
    await loadPopovers();
  });

  function setup() {
    const handle = createRef<HostHandle>();
    const { container: root } = render(<Host ref={handle} />);
    host = () => handle.current!;
    const box = root.querySelector('input') as HTMLInputElement;
    const type = (text: string) => {
      act(() => box.focus());
      fireEvent.input(box, { target: { value: text } });
    };
    const key = (name: string) => fireEvent.keyDown(box, { key: name });
    const options = () => [...root.querySelectorAll<HTMLElement>('[role="option"]')];
    const pick = (ids: readonly number[]) => act(() => host().setPicked(ids));
    return { root, box, type, key, options, pick };
  }

  it('lists the matching players by name as the term is typed, and passes the term up', () => {
    const { type, options, box } = setup();
    type('alex');
    expect(options().map((o) => o.querySelector('.name')!.textContent)).toEqual([
      'Alex Tóth',
      'Alexander Ovechkin',
    ]);
    expect(host().term).toEqual('alex');
    expect(box.getAttribute('aria-expanded')).toEqual('true');
  });

  it('names the box for screen readers when it has no visible label', () => {
    const { box, root } = setup();
    expect(root.querySelector('label')).toBeNull();
    expect(box.getAttribute('aria-label')).toEqual('Search player');
  });

  it('ticks a player on click, and unticks him on a second', () => {
    const { type, options } = setup();
    type('makar');
    fireEvent.click(options()[0]);
    expect(host().picked).toEqual([2]);
    expect(options()[0].getAttribute('aria-selected')).toEqual('true');

    fireEvent.click(options()[0]);
    expect(host().picked).toEqual([]);
  });

  it('ticks the highlighted player with the arrow keys and Enter', () => {
    const { type, key } = setup();
    type('alex');
    key('ArrowDown');
    key('Enter');
    expect(host().picked).toEqual([4]);
  });

  it('lists the picked players when nothing is typed, so one can be unticked', () => {
    const { type, options, pick } = setup();
    pick([1, 2]);
    type('');
    expect(options().map((o) => o.querySelector('.name')!.textContent)).toEqual([
      'Sidney Crosby',
      'Cale Makar',
    ]);
  });

  it('keeps the highlight on the picked list while only spaces are typed', () => {
    const { type, key, options, pick } = setup();
    pick([1, 2]);
    type('');
    key('ArrowDown');
    expect(options()[1].classList).toContain('active');

    type(' ');

    expect(options()[1].classList).toContain('active');
  });

  it('says so when nobody matches', () => {
    const { type, root, options } = setup();
    type('zzz');
    expect(options()).toHaveLength(0);
    expect(root.querySelector('.none')?.textContent).toContain('No players found');
  });

  it('closes the list on Escape, keeping the term while nobody is picked', () => {
    const { type, key, root } = setup();
    type('alex');
    key('Escape');
    expect(root.querySelector('[role="listbox"]')).toBeNull();
    expect(host().term).toEqual('alex');
  });

  it('empties the box as the list closes once players are picked', () => {
    const { type, root } = setup();
    type('makar');
    fireEvent.click(root.querySelector<HTMLElement>('[role="option"]')!);
    act(() => root.querySelector<HTMLButtonElement>('#elsewhere')!.focus());
    expect(root.querySelector('[role="listbox"]')).toBeNull();
    expect(host().term).toEqual('');
    expect(host().picked).toEqual([2]);
  });

  it('counts the picked players beside a button that clears them', () => {
    const { root, pick } = setup();
    pick([1, 2]);
    expect(root.querySelector('.picked-count')!.textContent).toContain('2 players');

    fireEvent.click(root.querySelector<HTMLButtonElement>('.picked-clear')!);
    expect(host().picked).toEqual([]);
    expect(root.querySelector('.picked')).toBeNull();
  });

  describe('the list behind the count', () => {
    async function openList() {
      const made = setup();
      made.pick([1, 2, 4]);
      await userEvent.click(made.root.querySelector<HTMLButtonElement>('.picked-count')!);
      await waitFor(() => expect(document.querySelector('.picked-list')).not.toBeNull());
      const rows = () => [...document.querySelectorAll<HTMLElement>('.picked-list li')];
      return { ...made, rows };
    }

    it('names the picked players without clearing them', async () => {
      const { rows } = await openList();
      expect(rows().map((row) => row.querySelector('.name')!.textContent)).toEqual([
        'Sidney Crosby',
        'Cale Makar',
        'Alexander Ovechkin',
      ]);
      expect(host().picked).toEqual([1, 2, 4]);
    });

    it('takes one player out, stays open and moves focus to the next row', async () => {
      const { rows } = await openList();
      fireEvent.click(rows()[1].querySelector('button')!);
      expect(host().picked).toEqual([1, 4]);
      expect(rows()).toHaveLength(2);
      expect(document.activeElement?.getAttribute('aria-label')).toEqual(
        'Remove Alexander Ovechkin',
      );
    });

    it('closes with the pill when the last player is taken out, leaving focus in the box', async () => {
      const { rows, root, box, pick } = await openList();
      pick([2]);
      fireEvent.click(rows()[0].querySelector('button')!);
      expect(host().picked).toEqual([]);
      expect(root.querySelector('.picked')).toBeNull();
      await waitFor(() => expect(document.querySelector('.picked-list')).toBeNull());
      expect(document.activeElement).toBe(box);
    });
  });
});
