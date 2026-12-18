import { fireEvent, render as renderCard, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import { loadPopovers } from '../../shared/popover/popover';

// Angular's projection-card.spec.ts, case for case. What Angular's spec reads off the tooltip
// directive's input is read here where a screen reader reads it: the description the trigger
// points at. The icon name, a field on Angular's component, is the name the tile's icon is given,
// read off a stand-in for the icon.

vi.mock('../../shared/icon/icon', () => ({
  Icon: ({ name }: { name: string }) => <app-icon data-name={name} />,
}));

const { ProjectionCard } = await import('./projection-card');

describe('ProjectionCard', () => {
  const projection: ProjectionSummaryResponse = {
    id: 'p1',
    kind: 'projection',
    name: 'My league',
    season: '20262027',
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    draftStatus: 'none',
    autoNamed: true,
  };

  const onEdit = vi.fn();
  const onShare = vi.fn();
  const onRemove = vi.fn();
  const onCopy = vi.fn();
  const onDraft = vi.fn();

  beforeAll(async () => {
    await loadPopovers();
  });

  beforeEach(() => {
    for (const spy of [onEdit, onShare, onRemove, onCopy, onDraft]) {
      spy.mockClear();
    }
  });

  const render = (overrides: Partial<ProjectionSummaryResponse> = {}, isPreparingShare = false) =>
    renderCard(
      <ul>
        <ProjectionCard
          projection={{ ...projection, ...overrides }}
          isPreparingShare={isPreparingShare}
          onEdit={onEdit}
          onShare={onShare}
          onRemove={onRemove}
          onCopyRequested={onCopy}
          onDraft={onDraft}
        />
      </ul>,
    ).container;

  /** Menu items live in the popover panel, outside the card's own DOM. */
  const menuItems = () => [...document.querySelectorAll<HTMLButtonElement>('.menu-item')];

  const openMenu = async (container: HTMLElement) => {
    await userEvent.click(container.querySelector<HTMLButtonElement>('.card-menu')!);
    await waitFor(() => expect(document.querySelector('.app-popover-panel')).not.toBeNull());
    return menuItems();
  };

  const menuItem = (label: string) =>
    menuItems().find((item) => item.textContent?.includes(label))!;

  /** What the tooltip on `selector` says: the text its trigger is described by. */
  const tooltip = (container: HTMLElement, selector: string) => {
    const id = container.querySelector(selector)?.getAttribute('aria-describedby');
    return id ? document.getElementById(id)?.textContent : null;
  };

  /** The tile's icon, by the name the icon set gives it. */
  const iconName = (container: HTMLElement) =>
    container.querySelector('.card-icon app-icon')?.getAttribute('data-name');

  /** Asks to delete from the menu, as Angular's spec does, and lets the confirmation draw. */
  const chooseDelete = async (container: HTMLElement) => {
    await openMenu(container);
    fireEvent.click(menuItem('Delete'));
    await waitFor(() => expect(container.querySelector('.confirm-text')).not.toBeNull());
  };

  it('renders the projection name and last-updated label', () => {
    const container = render();

    expect(container.textContent).toContain('My league');
    expect(container.textContent).toContain('Updated');
  });

  /** The name is cut to one line so every card in the grid is the same height. */
  it('carries the whole name on hover, for a name the card cuts short', () => {
    const container = render();

    expect(tooltip(container, '.card-name')).toEqual('My league');
  });

  describe('where the numbers came from', () => {
    const renderTile = (overrides: Partial<ProjectionSummaryResponse>) => {
      const container = render(overrides);
      return {
        icon: iconName(container),
        text: container.textContent,
        tile: container.querySelector<HTMLElement>('.card-icon')!,
        container,
      };
    };

    it('gives a projection the user built the table tile and no source line', () => {
      const { icon, text, tile } = renderTile({});

      expect(icon).toBe('table');
      expect(tile.classList).not.toContain('card-icon--spreadsheet');
      expect(text).not.toContain('From a spreadsheet');
    });

    it('says an uploaded spreadsheet is one, as the create page does', () => {
      const { icon, text, tile } = renderTile({ kind: 'imported' });

      expect(icon).toBe('spreadsheet');
      expect(tile.classList).toContain('card-icon--spreadsheet');
      expect(text).toContain('From a spreadsheet');
    });

    /** A follow is stored as `imported` too, and is nobody's spreadsheet. */
    it('does not call a followed board a spreadsheet', () => {
      const { icon, text, tile } = renderTile({
        kind: 'imported',
        origin: { authorUsername: 'alex', shareToken: 'tok123' },
      });

      expect(icon).toBe('link');
      expect(tile.classList).not.toContain('card-icon--spreadsheet');
      expect(text).toContain('Following alex');
      expect(text).not.toContain('From a spreadsheet');
    });

    /** A long username can push the updated time past the card's edge. */
    it('carries the whole meta line on hover, since it is cut to one line too', () => {
      const { container } = renderTile({
        kind: 'imported',
        origin: { authorUsername: 'alex', shareToken: 'tok123' },
      });

      expect(tooltip(container, '.card-meta')).toMatch(/^Following alex · Updated /);
    });
  });

  it('emits edit when Edit is clicked', async () => {
    const container = render();

    await userEvent.click(container.querySelector<HTMLButtonElement>('.edit')!);

    expect(onEdit).toHaveBeenCalledOnce();
  });

  it('keeps Share and Delete behind the menu rather than on the card itself', async () => {
    const container = render();

    expect(container.textContent).toContain('Edit');
    expect(container.textContent).not.toContain('Share');
    expect(container.textContent).not.toContain('Delete');

    const labels = (await openMenu(container)).map((item) => item.textContent?.trim());
    expect(labels).toEqual(['Share', 'Delete']);
  });

  it('emits share when the menu item is chosen', async () => {
    const container = render();
    await openMenu(container);

    fireEvent.click(menuItem('Share'));

    expect(onShare).toHaveBeenCalledOnce();
  });

  it('says a share is opening and blocks a second attempt while it prepares', async () => {
    const container = render({}, true);
    await openMenu(container);

    // The busy label is drawn by the indicator now, so the menu item carries no text of its own.
    const pending = document.querySelector('.menu-item app-loading-indicator')!;
    expect(pending.textContent).toContain('Opening');
    expect(pending.closest('button')?.disabled).toBe(true);
  });

  it('asks for confirmation before removing, then emits on confirm', async () => {
    const container = render();
    await chooseDelete(container);

    expect(container.textContent).toContain('Delete “My league”?');
    expect(onRemove).not.toHaveBeenCalled();

    await userEvent.click(container.querySelector<HTMLButtonElement>('.delete')!);

    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('puts focus on the question, not on the button that would delete', async () => {
    const container = render();
    await chooseDelete(container);

    // Choosing Delete destroys the menu focus was in, so the confirmation has to take it —
    // but landing on "Yes, delete" would let the keypress that opened the item confirm too.
    await waitFor(() =>
      expect(document.activeElement).toEqual(container.querySelector('.confirm-text')),
    );
  });

  it('does not remove when the confirmation is cancelled', async () => {
    const container = render();
    await chooseDelete(container);

    await userEvent.click(container.querySelector<HTMLButtonElement>('.cancel')!);

    expect(onRemove).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Edit');
  });

  /**
   * A board holds no draft any more — a draft is a row of its own, and a board can have any
   * number of them — so the card neither labels itself after one nor carries a pill about one.
   * The drafts are listed, resumed and discarded on the draft page.
   */
  it('offers to start a draft, and says nothing about drafts already played', () => {
    const container = render({ draftStatus: 'in_progress' });

    expect(container.querySelector('.draft')?.textContent).toContain('Draft Mode');
    expect(container.textContent).not.toContain('Draft in progress');
    expect(container.textContent).not.toContain('Draft complete');
  });

  describe('a board imported from a share link', () => {
    const imported: Partial<ProjectionSummaryResponse> = {
      kind: 'imported',
      name: "Alex's board",
      origin: { shareToken: 'abc123', authorUsername: 'alex' },
    };

    it('says whose numbers it holds', () => {
      const container = render(imported);

      expect(container.textContent).toContain('Following alex');
    });

    /** A share credits the account that publishes it; this board is not theirs to publish. */
    it('does not offer to share it', async () => {
      const container = render(imported);
      await openMenu(container);

      expect(document.querySelector('.menu-item.share')).toBeNull();
    });

    /** The editor opens a follow read-only, so a button promising an edit would be a lie. */
    it('offers to view it rather than to edit it', () => {
      const container = render(imported);

      expect(container.querySelector('.edit')?.textContent?.trim()).toEqual('View');
    });

    it('still offers to delete it', async () => {
      const container = render(imported);
      await openMenu(container);

      expect(document.querySelector('.menu-item.delete')).not.toBeNull();
    });

    /** The way to a projection of one's own, which a follow is not. */
    it('offers a copy from the menu', async () => {
      const container = render(imported);
      await openMenu(container);

      fireEvent.click(document.querySelector<HTMLButtonElement>('.menu-item.copy')!);

      expect(onCopy).toHaveBeenCalledOnce();
    });
  });

  /**
   * A spreadsheet import carries the same `imported` kind as a follow but no origin: it is the
   * user's own rows, and nothing about it is read-only.
   */
  describe('a projection imported from a spreadsheet', () => {
    it('is edited, shared and never offered a copy, like the rest of their own work', async () => {
      const container = render({ kind: 'imported', name: 'My spreadsheet' });

      expect(container.querySelector('.edit')?.textContent?.trim()).toEqual('Edit');
      await openMenu(container);
      expect(document.querySelector('.menu-item.share')).not.toBeNull();
      expect(document.querySelector('.menu-item.copy')).toBeNull();
    });
  });

  // Not in Angular's spec: Draft Mode, which is a router link there.
  it('starts a draft from Draft Mode', async () => {
    const container = render();

    await userEvent.click(container.querySelector<HTMLButtonElement>('.draft')!);

    expect(onDraft).toHaveBeenCalledOnce();
  });
});
