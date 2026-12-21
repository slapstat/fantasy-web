import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PopoverTriggerDirective } from './popover-trigger.directive';
import { OpenPopovers } from './open-popovers';

@Component({
  imports: [PopoverTriggerDirective],
  template: `
    <button id="labelled" [appPopover]="menu">League setup</button>
    <button id="icon-only" aria-label="Column settings for Goals" [appPopover]="menu"></button>
    <button id="renamed" popoverLabel="Compare with" [appPopover]="menu">15 Oct</button>
    <button id="chosen" [appPopover]="choices">Pick one</button>
    <button id="elsewhere">Elsewhere</button>
    <ng-template #menu>
      <button id="menu-item">Hide column</button>
      <input id="decimals" type="number" />
      <input id="search" type="search" />
    </ng-template>
    <ng-template #choices>
      <button id="first-choice">First</button>
      <button id="made-choice" data-popover-initial-focus>Second</button>
    </ng-template>
  `,
})
class HostComponent {}

function panel(): HTMLElement | null {
  return document.querySelector('.app-popover-panel');
}

describe('PopoverTriggerDirective and OpenPopovers', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [HostComponent] }));

  function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const button = (id: string) =>
      fixture.nativeElement.querySelector(`#${id}`) as HTMLButtonElement;
    return { fixture, button };
  }

  it('clears an open popover when a dialog takes the screen', () => {
    const { button } = setup();
    button('labelled').click();
    expect(panel()).toBeTruthy();

    // What a blocking dialog does on the way in: the menu that raised it has no reason of its
    // own to close, so it would sit on top of the dialog.
    TestBed.inject(OpenPopovers).closeAll();

    expect(panel()).toBeNull();
  });

  it('moves focus into the popover so a keyboard user lands in the menu they opened', () => {
    const { button } = setup();
    button('labelled').click();

    expect(document.activeElement?.id).toEqual('menu-item');
  });

  it('returns focus to the trigger when Escape closes the popover', () => {
    const { button } = setup();
    const trigger = button('labelled');
    trigger.click();

    panel()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(panel()).toBeNull();
    expect(document.activeElement).toEqual(trigger);
  });

  it('closes on Enter in a value field and hands focus back to the trigger', () => {
    const { button } = setup();
    const trigger = button('labelled');
    trigger.click();
    const field = document.querySelector<HTMLInputElement>('#decimals')!;
    field.focus();

    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(panel()).toBeNull();
    expect(document.activeElement).toEqual(trigger);
  });

  it('spends the Enter that closes it, so its keypress cannot click the trigger open again', () => {
    const { button } = setup();
    button('labelled').click();
    const field = document.querySelector<HTMLInputElement>('#decimals')!;
    field.focus();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

    field.dispatchEvent(enter);

    // A browser sends no keypress after a keydown whose default is prevented, and it is the
    // keypress that a focused button answers with a click.
    expect(enter.defaultPrevented).toBe(true);
  });

  it('leaves the Enter in a search box to the box', () => {
    const { button } = setup();
    button('labelled').click();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

    document.querySelector('#search')?.dispatchEvent(enter);

    expect(enter.defaultPrevented).toBe(false);
  });

  it('stays open on Enter in a search box, whose list is what the user is after', () => {
    const { button } = setup();
    button('labelled').click();

    document
      .querySelector('#search')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(panel()).toBeTruthy();
  });

  it('stays open on the Enter that confirms an IME composition', () => {
    const { button } = setup();
    button('labelled').click();

    document
      .querySelector('#decimals')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
      );

    expect(panel()).toBeTruthy();
  });

  it('closes itself when focus leaves for the rest of the page', () => {
    const { button } = setup();
    button('labelled').click();

    const outside = button('elsewhere');
    document
      .querySelector('#menu-item')
      ?.dispatchEvent(new FocusEvent('focusout', { relatedTarget: outside, bubbles: true }));

    expect(panel()).toBeNull();
    // Focus is on its way out of the menu, so closing must not drag it back to the trigger.
    expect(document.activeElement).not.toEqual(button('labelled'));
  });

  it('stays open while focus moves between controls inside it', () => {
    const { button } = setup();
    button('labelled').click();
    const item = document.querySelector('#menu-item') as HTMLElement;

    item.dispatchEvent(new FocusEvent('focusout', { relatedTarget: item, bubbles: true }));

    expect(panel()).not.toBeNull();
  });

  it("names the panel after the trigger's own label when the trigger is icon-only", () => {
    const { button } = setup();
    button('icon-only').click();

    expect(panel()?.getAttribute('aria-label')).toEqual('Column settings for Goals');
    expect(panel()?.getAttribute('role')).toEqual('dialog');
  });

  it('names the panel after the trigger text when there is any', () => {
    const { button } = setup();
    button('labelled').click();

    expect(panel()?.getAttribute('aria-label')).toEqual('League setup');
  });

  it('names the panel as told to, where the trigger text is only the value picked', () => {
    const { button } = setup();
    button('renamed').click();

    expect(panel()?.getAttribute('aria-label')).toEqual('Compare with');
  });

  it('opens on the control marked as the choice already made, not the first one', () => {
    const { button } = setup();
    button('chosen').click();

    expect(document.activeElement?.id).toEqual('made-choice');
  });

  it('closes, and says so on the trigger, when its trigger scrolls out of the window', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    try {
      const { fixture, button } = setup();
      button('labelled').click();
      fixture.detectChanges();
      button('labelled').getBoundingClientRect = () =>
        ({ top: -300, bottom: -270, left: 10, right: 110, width: 100, height: 30 }) as DOMRect;

      frames.splice(0).forEach((callback) => callback(0));
      fixture.detectChanges();

      expect(panel()).toBeNull();
      expect(button('labelled').getAttribute('aria-expanded')).toBe('false');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
