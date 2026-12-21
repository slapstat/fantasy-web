import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import {
  FREE_PRESET,
  isSeasonSpan,
  PRESETS,
  type SeasonSpan,
} from '../../../../src/app/whos-hot/game-range-selector/game-range';
import { renderAt } from '../../../testing/render-at';
import { GameRangeSelector } from './game-range-selector';

// Angular's game-range-selector.spec.ts, case for case. Angular's calls the component's methods
// and reads its models; these press, type and hover where those methods are bound, and read the
// models back from what the selector hands its page.

/** What the selector's two-way bindings hold, as the page it is drawn on keeps them. */
interface Models {
  fromGame: number;
  toGame: number;
  lastGames: number | null;
  seasonSpan: SeasonSpan | null;
  perGame: boolean;
  minGames: number;
}

interface HarnessProps {
  readonly initial: Models;
  readonly scheduleLength: number;
  readonly latestGame: number;
  readonly locked?: boolean;
  readonly record: (models: Partial<Models>) => void;
}

/** The page around the selector: each model kept, as Angular's two-way binding keeps it. */
function Harness({ initial, scheduleLength, latestGame, locked, record }: HarnessProps) {
  const [fromGame, setFromGame] = useState(initial.fromGame);
  const [toGame, setToGame] = useState(initial.toGame);
  const [lastGames, setLastGames] = useState(initial.lastGames);
  const [seasonSpan, setSeasonSpan] = useState(initial.seasonSpan);
  const [perGame, setPerGame] = useState(initial.perGame);
  const [minGames, setMinGames] = useState(initial.minGames);
  return (
    <GameRangeSelector
      scheduleLength={scheduleLength}
      latestGame={latestGame}
      locked={locked}
      fromGame={fromGame}
      onFromGameChange={(game) => {
        record({ fromGame: game });
        setFromGame(game);
      }}
      toGame={toGame}
      onToGameChange={(game) => {
        record({ toGame: game });
        setToGame(game);
      }}
      lastGames={lastGames}
      onLastGamesChange={(count) => {
        record({ lastGames: count });
        setLastGames(count);
      }}
      seasonSpan={seasonSpan}
      onSeasonSpanChange={(span) => {
        record({ seasonSpan: span });
        setSeasonSpan(span);
      }}
      perGame={perGame}
      onPerGameChange={(on) => {
        record({ perGame: on });
        setPerGame(on);
      }}
      minGames={minGames}
      onMinGamesChange={(games) => {
        record({ minGames: games });
        setMinGames(games);
      }}
    />
  );
}

interface Season {
  scheduleLength: number;
  latestGame: number;
  lastGames: number | null;
  seasonSpan?: SeasonSpan | null;
}

const TRACK_WIDTH = 400;

/** The selector as Angular's spec renders it, and what a reader of it can see and do. */
function renderSelector(
  fromGame = 63,
  toGame = 82,
  locked = false,
  season: Season = { scheduleLength: 82, latestGame: 82, lastGames: null },
) {
  const models: Models = {
    fromGame,
    toGame,
    lastGames: season.lastGames,
    seasonSpan: season.seasonSpan ?? null,
    perGame: false,
    minGames: 1,
  };
  // Inside a router: the way out of the lock links to /premium, a page React serves.
  const view = renderAt(
    <Harness
      initial={{ ...models }}
      scheduleLength={season.scheduleLength}
      latestGame={season.latestGame}
      locked={locked}
      record={(changed) => Object.assign(models, changed)}
    />,
    '/whos-hot',
  );
  const container = view.container;
  const pill = (label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('button.preset')].find(
      (button) => button.textContent.trim() === label,
    )!;
  const box = (label: string) => within(container).getByLabelText<HTMLInputElement>(label);
  const track = container.querySelector<HTMLElement>('.track')!;
  track.getBoundingClientRect = () => ({ left: 0, width: TRACK_WIDTH }) as DOMRect;
  const thumbs = [...container.querySelectorAll<HTMLInputElement>('input.thumb')];
  return {
    container,
    models,
    pill,
    pills: () => [...container.querySelectorAll<HTMLButtonElement>('button.preset')],
    applyPreset: (label: string) => fireEvent.click(pill(label)),
    isPresetActive: (label: string) => pill(label).getAttribute('aria-pressed') === 'true',
    /** Angular's `onFromInput`, through the box that types the range's start. */
    onFromInput: (value: number) =>
      fireEvent.input(box('First game in the range'), { target: { value: String(value) } }),
    /** Angular's `onToInput`, through the box that types the range's end. */
    onToInput: (value: number) =>
      fireEvent.input(box('Last game in the range'), { target: { value: String(value) } }),
    togglePerGame: () =>
      fireEvent.click(within(container).getByRole('switch', { name: 'Per game' })),
    /** Angular's `onMinGamesInput`: the box is only drawn while the board is scored per game. */
    onMinGamesInput: (value: number) =>
      fireEvent.input(box('Min. games'), { target: { value: String(value) } }),
    summary: () => container.querySelector('.range-summary')!.textContent,
    fillStyle: () => container.querySelector<HTMLElement>('.track-fill')!.style,
    /** A hover a given fraction of the way along a track that starts at the viewport's left edge. */
    hoverAt: (fraction: number, buttons = 0) =>
      fireEvent.pointerMove(track, { clientX: fraction * TRACK_WIDTH, buttons }),
    activeThumb: () => {
      const onTop = thumbs.findIndex((thumb) => thumb.classList.contains('thumb--on-top'));
      return onTop === 0 ? 'from' : 'to';
    },
  };
}

/** A free account: opened on the one range it is allowed, with everything else shut. */
const renderLocked = () =>
  renderSelector(78, 82, true, { scheduleLength: 82, latestGame: 82, lastGames: 5 });

/** 2026-27 in November: an 84-game season whose furthest team has played twelve. */
const renderMidSeason = () =>
  renderSelector(1, 12, false, { scheduleLength: 84, latestGame: 12, lastGames: null });

describe('GameRangeSelector', () => {
  it('counts the span inclusively', () => {
    const selector = renderSelector(50, 82);

    expect(selector.summary()).toEqual('33 games');
  });

  it('describes a one-game span in the singular', () => {
    expect(renderSelector(41, 41).summary()).toEqual('1 game');
  });

  it('keeps a last-N preset as a count, and shows it back from the latest game', () => {
    const selector = renderSelector(1, 82);

    selector.applyPreset('Last 20');

    expect(selector.models.lastGames).toEqual(20);
    expect(selector.models.fromGame).toEqual(63);
    expect(selector.models.toGame).toEqual(82);

    selector.applyPreset('Last 5');

    expect(selector.models.lastGames).toEqual(5);
    expect(selector.models.fromGame).toEqual(78);
    expect(selector.models.toGame).toEqual(82);
  });

  it('shows the last five of a season underway where they are, not at the end of its schedule', () => {
    const selector = renderMidSeason();

    selector.applyPreset('Last 5');

    // Counting back from 84 asked November for games 80-84, which nobody had played.
    expect(selector.models.lastGames).toEqual(5);
    expect(selector.models.fromGame).toEqual(8);
    expect(selector.models.toGame).toEqual(12);
  });

  describe('a few nights into a season, before any team has played the last N', () => {
    /** 2026-27 with the furthest team on its game `latestGame`, opened on the free range. */
    const renderEarly = (latestGame: number) =>
      renderSelector(1, latestGame, false, { scheduleLength: 84, latestGame, lastGames: 5 });

    it('draws the last 5 after one night as games 0-1, reaching back before the first game', () => {
      const selector = renderEarly(1);

      selector.applyPreset(FREE_PRESET.label);

      // 1-1 asked only about players who had dressed, and every team yet to play was missing.
      expect(selector.models.fromGame).toEqual(0);
      expect(selector.models.toGame).toEqual(1);
      expect(selector.summary()).toEqual('1 game');
    });

    it('keeps reaching back until the season has five games in it', () => {
      const selector = renderEarly(4);

      selector.applyPreset(FREE_PRESET.label);
      expect([selector.models.fromGame, selector.models.toGame]).toEqual([0, 4]);

      const fifthNight = renderEarly(5);
      fifthNight.applyPreset(FREE_PRESET.label);
      expect([fifthNight.models.fromGame, fifthNight.models.toGame]).toEqual([1, 5]);
    });

    it('does the same for the longer last-N presets', () => {
      const selector = renderEarly(7);

      selector.applyPreset('Last 10');

      expect([selector.models.fromGame, selector.models.toGame]).toEqual([0, 7]);
      expect(selector.summary()).toEqual('7 games');
    });

    it('says a start before the first game is not a game of its own', () => {
      expect(renderSelector(0, 3).summary()).toEqual('3 games');
    });
  });

  it('splits the season into halves that meet without overlapping', () => {
    const selector = renderSelector();

    selector.applyPreset('First half');
    const firstHalfEnd = selector.models.toGame;
    selector.applyPreset('Second half');

    expect(selector.models.lastGames).toEqual(null);
    expect(selector.models.fromGame).toEqual(firstHalfEnd + 1);
    expect(selector.models.toGame).toEqual(82);
  });

  it('draws the halves and the full season on an 84-game schedule as 84 games', () => {
    const selector = renderMidSeason();

    selector.applyPreset('First half');
    expect(selector.models.toGame).toEqual(42);

    selector.applyPreset('Full season');
    expect(selector.models.fromGame).toEqual(0);
    expect(selector.models.toGame).toEqual(84);
    expect(selector.summary()).toEqual('84 games');
  });

  it('starts the first half and the full season before the first game, like the season does', () => {
    const selector = renderMidSeason();

    // Both run from the season's start, so both take in the players yet to play: on the second
    // night "Full season" listed only the ones who had dressed.
    selector.applyPreset('First half');
    expect([selector.models.fromGame, selector.models.toGame]).toEqual([0, 42]);

    selector.applyPreset('Full season');
    expect([selector.models.fromGame, selector.models.toGame]).toEqual([0, 84]);

    // The second half starts where the first ended, and asks only who dressed in it.
    selector.applyPreset('Second half');
    expect(selector.models.fromGame).toEqual(43);
  });

  it('marks the season pill that is kept', () => {
    const selector = renderSelector(0, 82, false, {
      scheduleLength: 82,
      latestGame: 82,
      lastGames: null,
      seasonSpan: 'fullSeason',
    });

    expect(selector.isPresetActive('Full season')).toEqual(true);
    expect(selector.isPresetActive('Last 10')).toEqual(false);
  });

  it('keeps a season pill by name, so the page can draw it against another season', () => {
    const selector = renderSelector();

    selector.applyPreset('Second half');
    expect(selector.models.seasonSpan).toEqual('secondHalf');
    expect(selector.models.lastGames).toEqual(null);

    // A last-N pill lets it go: at most one of the two is ever kept.
    selector.applyPreset('Last 10');
    expect(selector.models.seasonSpan).toEqual(null);
    expect(selector.models.lastGames).toEqual(10);
  });

  it('does not light a season pill for a range dragged onto the same games', () => {
    const selector = renderSelector(0, 82);

    // Games 0-82 by hand stay 0-82 in an 84-game season; a lit "Full season" would say they
    // follow the season, and they don't.
    expect(selector.isPresetActive('Full season')).toEqual(false);
  });

  it('marks a last-N preset by its count, not by the games it happens to show', () => {
    const selector = renderLocked();

    expect(selector.isPresetActive(FREE_PRESET.label)).toEqual(true);
    expect(selector.isPresetActive('Second half')).toEqual(false);
  });

  it('turns a last-N preset into the range it showed once a handle moves', () => {
    const selector = renderSelector(78, 82, false, {
      scheduleLength: 82,
      latestGame: 82,
      lastGames: 5,
    });

    selector.onFromInput(70);

    expect(selector.models.lastGames).toEqual(null);
    expect(selector.models.fromGame).toEqual(70);
    expect(selector.models.toGame).toEqual(82);
  });

  it('turns a season pill into the range it showed once either handle moves', () => {
    const secondHalf = { scheduleLength: 82, latestGame: 82, lastGames: null };
    const fromMoved = renderSelector(42, 82, false, { ...secondHalf, seasonSpan: 'secondHalf' });
    fromMoved.onFromInput(50);
    expect(fromMoved.models.seasonSpan).toEqual(null);
    expect([fromMoved.models.fromGame, fromMoved.models.toGame]).toEqual([50, 82]);

    const toMoved = renderSelector(42, 82, false, { ...secondHalf, seasonSpan: 'secondHalf' });
    toMoved.onToInput(70);
    expect(toMoved.models.seasonSpan).toEqual(null);
    expect([toMoved.models.fromGame, toMoved.models.toGame]).toEqual([42, 70]);
  });

  it('knows the season pills it can draw, and nothing else', () => {
    expect(isSeasonSpan('fullSeason')).toEqual(true);
    // A value stored by some other build, or typed into localStorage by hand.
    expect(isSeasonSpan('lastWeek')).toEqual(false);
    expect(isSeasonSpan('toString')).toEqual(false);
    expect(isSeasonSpan(null)).toEqual(false);
  });

  it('pushes the upper bound along when the lower one passes it', () => {
    const selector = renderSelector(10, 20);

    selector.onFromInput(60);

    expect(selector.models.fromGame).toEqual(60);
    expect(selector.models.toGame).toEqual(60);
  });

  it('pulls the lower bound back when the upper one drops below it', () => {
    const selector = renderSelector(50, 82);

    selector.onToInput(20);

    expect(selector.models.toGame).toEqual(20);
    expect(selector.models.fromGame).toEqual(20);
  });

  it('clamps a bound to the schedule', () => {
    const selector = renderSelector();

    selector.onToInput(500);
    expect(selector.models.toGame).toEqual(82);

    // The start may reach back before the first game, and no further.
    selector.onFromInput(-5);
    expect(selector.models.fromGame).toEqual(0);
  });

  it('holds the end at the first game or later, since a range has to hold a game', () => {
    const selector = renderSelector(0, 10);

    selector.onToInput(0);

    expect(selector.models.toGame).toEqual(1);
    expect(selector.models.fromGame).toEqual(0);
  });

  it('clamps to the season it is showing, which is 84 games from 2026-27', () => {
    const selector = renderMidSeason();

    selector.onToInput(500);

    expect(selector.models.toGame).toEqual(84);
  });

  it('holds the minimum-games filter to the season, not to the range', () => {
    const selector = renderSelector(70, 82);
    selector.togglePerGame();

    selector.onMinGamesInput(40);
    expect(selector.models.minGames).toEqual(40);

    selector.onMinGamesInput(500);
    expect(selector.models.minGames).toEqual(82);
  });

  it('leaves the minimum alone when the range moves', () => {
    const selector = renderSelector(1, 82);
    selector.togglePerGame();
    selector.onMinGamesInput(25);

    selector.onFromInput(80);
    selector.onToInput(81);
    selector.applyPreset('Last 5');

    expect(selector.models.minGames).toEqual(25);
    expect(screen.getByLabelText<HTMLInputElement>('Min. games').value).toEqual('25');
  });

  it('offers the minimum-games filter only while the leaderboard is scored per game', () => {
    const selector = renderSelector();

    expect(selector.container.querySelectorAll('#min-games')).toHaveLength(0);

    selector.togglePerGame();

    expect(selector.container.querySelectorAll('#min-games')).toHaveLength(1);
    // Drawn with the minimum it is bound to, as Angular's binding writes it on the box's first
    // check.
    expect(selector.container.querySelector<HTMLInputElement>('#min-games')!.value).toEqual('1');
  });

  it('toggles the per-game view', () => {
    const selector = renderSelector();

    selector.togglePerGame();

    expect(selector.models.perGame).toEqual(true);
  });

  it('draws the band between the two handles', () => {
    const selector = renderSelector(41, 82);

    // 41 of the 82 steps in from before the first game, and all the way to the end.
    expect(selector.fillStyle().left).toContain('50.000%');
    expect(selector.fillStyle().right).toContain('0.000%');
  });

  it('insets the band by half a handle so it stays under them at the ends', () => {
    const full = renderSelector(0, 82).fillStyle();

    // Both ends sit at 0%, yet the handle centres are half a handle inside the track — so the
    // band has to be pushed in by the same amount rather than reaching the edges.
    expect(full.left).toContain('0.5000 * var(--thumb-size)');
    expect(full.right).toContain('0.5000 * var(--thumb-size)');
  });

  it('raises whichever handle the pointer is nearest, so a narrow range stays draggable', () => {
    const selector = renderSelector(40, 42);

    selector.hoverAt(0.1);
    expect(selector.activeThumb()).toEqual('from');

    selector.hoverAt(0.9);
    expect(selector.activeThumb()).toEqual('to');
  });

  it('leaves the handles alone mid-drag, when a press already owns the pointer', () => {
    const selector = renderSelector(40, 42);
    selector.hoverAt(0.1);

    selector.hoverAt(0.9, 1);

    expect(selector.activeThumb()).toEqual('from');
  });

  it('names the presets and the rail under them with the same visible label', () => {
    const { container } = renderSelector();

    const label = container.querySelector<HTMLElement>('#whos-hot-range-label')!;
    const group = container.querySelector<HTMLElement>('.range-group')!;

    expect(label.textContent.trim()).toEqual('Game range');
    expect(group.getAttribute('role')).toEqual('group');
    // Labelled by the word on screen rather than by an aria-label nobody else can read.
    expect(group.getAttribute('aria-labelledby')).toEqual(label.id);
    expect(group.getAttribute('aria-label')).toEqual(null);
  });

  it('keeps the pills and the rail inside that one group, not beside each other', () => {
    const { container } = renderSelector();

    const group = container.querySelector<HTMLElement>('.range-group')!;

    // The label governs both halves of the question, so both have to sit under it — the rail
    // used to be a sibling row of the bar with nothing tying it to the name above it.
    expect(group.querySelector('.presets')).toBeTruthy();
    expect(group.querySelector('.range-slider')).toBeTruthy();
  });

  it('names the whole row for everything in it, not just the range on the left of it', () => {
    const { container } = renderSelector();

    const bar = container.querySelector<HTMLElement>('.range-bar')!;

    // Naming the region 'Game range' would repeat the label inside it and leave the scoring
    // options out of the name.
    expect(bar.getAttribute('aria-label')).toEqual('Game range and scoring options');
  });

  it('leaves every preset alive while the range is not locked', () => {
    const selector = renderSelector();

    expect(selector.pills()).toHaveLength(PRESETS.length);
    expect(selector.pills().every((pill) => !pill.disabled)).toEqual(true);
    expect(selector.container.querySelectorAll('.premium-lock').length).toEqual(0);
  });

  it('locks every preset but the free one, so the row still shows what is being measured', () => {
    const selector = renderLocked();

    const locked = selector.pills().filter((pill) => pill.disabled);

    expect(locked.map((pill) => pill.textContent.trim())).toEqual([
      'Last 10',
      'Last 20',
      'Last 30',
      'First half',
      'Second half',
      'Full season',
    ]);
    expect(selector.pill(FREE_PRESET.label).disabled).toEqual(false);
    expect(FREE_PRESET.label).toEqual('Last 5');
    expect(FREE_PRESET.lastGames).toEqual(5);
  });

  it('disables the locked pills and leaves the free one pressable', async () => {
    const selector = renderLocked();

    expect(selector.pill('Last 5').disabled).toEqual(false);
    expect(selector.pill('Full season').disabled).toEqual(true);

    // Pressed for real: the free pill answers and the flat one does not.
    await userEvent.click(selector.pill('Full season'));
    expect(selector.models.seasonSpan).toEqual(null);
    await userEvent.click(selector.pill('Last 5'));
    expect(selector.models.lastGames).toEqual(5);
  });

  it('shuts the rail and both boxes, not just the presets', () => {
    const { container } = renderLocked();

    // The pills are the named way in and the rail is the exact one. Leaving either open would
    // hand the whole feature over.
    const inputs = [...container.querySelectorAll<HTMLInputElement>('.range-slider input')];

    expect(inputs.length).toEqual(4);
    expect(inputs.every((input) => input.disabled)).toEqual(true);
    expect(container.querySelector('.track')!.classList).toContain('track--locked');
  });

  it('offers the way out of the lock, on the row it applies to', () => {
    const { container } = renderLocked();

    const lock = container.querySelector<HTMLAnchorElement>('.premium-lock')!;

    expect(lock.textContent.trim()).toEqual('Premium');
    // A link to the Premium page rather than a dead badge: being told the feature is paid for
    // is only half of it.
    expect(lock.getAttribute('href')).toEqual('/premium');
    expect(container.querySelector('.presets')!.contains(lock)).toEqual(true);
  });

  it('leaves the season to the page, so the bar asks one question rather than two', () => {
    const { container } = renderSelector();

    // It framed every number on the page, not just this row, and as a one-line column beside a
    // two-line one it left a hole under itself the height of the rail.
    expect(container.querySelectorAll('select.season-select').length).toEqual(0);
  });
});
