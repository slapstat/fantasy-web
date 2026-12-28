import { act, fireEvent, render as renderDialog } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AVATAR_SIDE,
  type AvatarCrop,
  centredCrop,
  type ImageSize,
} from '../../../src/app/models/avatar-crop';
import { AvatarCropDialog, type AvatarCropDialogProps } from './avatar-crop-dialog';

/**
 * Angular's avatar-crop-dialog.spec.ts, case for case. jsdom loads no images and lays nothing
 * out, so the two things the dialog cannot get by itself are given to it: the picture's size,
 * which the browser would report on load, and the viewport's size on screen, which is what turns a
 * drag into a distance in the picture. The crop is the component's own state, which Angular's
 * spec reads off the component; this one reads it the way the page does, from Save.
 */
describe('AvatarCropDialog', () => {
  const PHOTO: ImageSize = { width: 800, height: 533 };
  const VIEWPORT_SIDE = 280;

  const file = new File([new Uint8Array([1, 2, 3])], 'me.jpg', { type: 'image/jpeg' });
  const createObjectURL = vi.fn(() => 'blob:picture');
  const revokeObjectURL = vi.fn();
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  const onClosed = vi.fn();
  const onUnreadable = vi.fn();
  const onConfirmed = vi.fn<(crop: AvatarCrop) => void>();

  beforeEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    onClosed.mockReset();
    onUnreadable.mockReset();
    onConfirmed.mockReset();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  });

  afterEach(() => {
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
  });

  const render = (props: Partial<AvatarCropDialogProps> = {}) => {
    const view = renderDialog(
      <AvatarCropDialog
        file={file}
        onClosed={onClosed}
        onUnreadable={onUnreadable}
        onConfirmed={onConfirmed}
        {...props}
      />,
    );
    // The dialog is drawn at the end of the body, outside what holds the component.
    const container = document.body;
    const viewport = container.querySelector<HTMLElement>('.viewport')!;
    // A square of this side at the origin, which is all the drag conversion reads.
    viewport.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: VIEWPORT_SIDE, height: VIEWPORT_SIDE }) as DOMRect;
    return { ...view, container };
  };

  const picture = (container: HTMLElement) =>
    container.querySelector<HTMLImageElement>('.picture')!;

  /** What the browser reports once it has the file: the only way the dialog learns the size. */
  const load = (container: HTMLElement, size: ImageSize) => {
    const image = picture(container);
    Object.defineProperty(image, 'naturalWidth', { configurable: true, value: size.width });
    Object.defineProperty(image, 'naturalHeight', { configurable: true, value: size.height });
    fireEvent.load(image);
  };

  const opened = (size: ImageSize = PHOTO) => {
    const view = render();
    load(view.container, size);
    return view.container;
  };

  const pointer = (type: string, x: number, y: number) => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true });
    Object.defineProperty(event, 'pointerId', { value: 7 });
    return event;
  };

  const drag = (container: HTMLElement, dx: number, dy: number) => {
    const viewport = container.querySelector<HTMLElement>('.viewport')!;
    act(() => {
      viewport.dispatchEvent(pointer('pointerdown', 100, 100));
    });
    act(() => {
      viewport.dispatchEvent(pointer('pointermove', 100 + dx, 100 + dy));
    });
    act(() => {
      viewport.dispatchEvent(pointer('pointerup', 100 + dx, 100 + dy));
    });
  };

  const press = (container: HTMLElement, key: string) =>
    fireEvent.keyDown(container.querySelector<HTMLElement>('.viewport')!, { key });

  const zoomSlider = (container: HTMLElement) =>
    container.querySelector<HTMLInputElement>('input[type="range"]');

  const button = (container: HTMLElement, label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
      candidate.textContent?.trim().startsWith(label),
    );

  /** The crop as it stands: what Save would hand the page, or null where Save is not offered. */
  const crop = (container: HTMLElement): AvatarCrop | null => {
    const save = button(container, 'Save')!;
    if (save.disabled) {
      return null;
    }
    onConfirmed.mockClear();
    fireEvent.click(save);
    return onConfirmed.mock.calls[0]?.[0] ?? null;
  };

  it('shows the picked file without uploading it', () => {
    const { container } = render();

    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(picture(container).getAttribute('src')).toEqual('blob:picture');
  });

  it('opens on the middle of the picture, as the app cropped before there was a dialog', () => {
    const container = opened();

    expect(crop(container)).toEqual(centredCrop(PHOTO));
  });

  it('draws the picture behind the circle at the size the crop implies', () => {
    const container = opened();

    // The 533px square fills the viewport, so the 800px photo is 800/533 viewports wide and its
    // left edge sits 133.5/533 of a viewport outside it.
    expect(picture(container).style.width).toEqual(`${(800 / 533) * 100}%`);
    expect(picture(container).style.left).toEqual(`${(-133.5 / 533) * 100}%`);
    expect(picture(container).style.top).toEqual('0%');
  });

  it('moves the picture with the drag, so the square travels the other way', () => {
    const container = opened();

    drag(container, -40, 0);

    // 40px of a 280px viewport is 40/280 of the 533px square.
    expect(crop(container)?.x).toBeCloseTo(133.5 + (40 / VIEWPORT_SIDE) * 533, 6);
  });

  it('stops the picture at its own edge instead of dragging past it', () => {
    const container = opened();

    drag(container, -4000, 0);

    expect(crop(container)).toEqual({ x: 800 - 533, y: 0, side: 533 });
  });

  it('moves the picture with the arrow keys, the way dragging it does', () => {
    const container = opened();

    // Right drags the picture right by 4% of the viewport, so the square goes left by as much of
    // the photo: the same direction a drag of that distance would take it.
    press(container, 'ArrowRight');

    expect(crop(container)?.x).toBeCloseTo(133.5 - 533 * 0.04, 6);

    press(container, 'ArrowLeft');

    expect(crop(container)?.x).toBeCloseTo(133.5, 6);
  });

  it('leaves a key it has no use for alone', () => {
    const container = opened();

    press(container, 'a');

    expect(crop(container)).toEqual(centredCrop(PHOTO));
  });

  it('zooms to the slider, keeping the middle of the square', () => {
    const container = opened();

    fireEvent.change(zoomSlider(container)!, { target: { value: '2' } });

    const zoomed = crop(container)!;
    expect(zoomed.side).toBeCloseTo(533 / 2, 6);
    expect(zoomed.x + zoomed.side / 2).toBeCloseTo(400, 6);
  });

  it('offers zoom no further than the picture has pixels for', () => {
    const container = opened({ width: 1024, height: 1024 });

    expect(zoomSlider(container)?.getAttribute('max')).toEqual(String(1024 / AVATAR_SIDE));
  });

  it('offers no zoom at all on a picture smaller than the square it saves', () => {
    const container = opened({ width: 200, height: 150 });

    expect(zoomSlider(container)).toBeNull();
  });

  it('puts the square back in the middle when reset', () => {
    const container = opened();
    drag(container, -60, 0);

    fireEvent.click(button(container, 'Reset')!);

    expect(crop(container)).toEqual(centredCrop(PHOTO));
  });

  it('hands the placed square to the page to save', () => {
    const container = opened();

    drag(container, -40, 0);
    fireEvent.click(button(container, 'Save')!);

    expect(onConfirmed).toHaveBeenCalledTimes(1);
    expect(onConfirmed.mock.calls[0][0].x).toBeCloseTo(133.5 + (40 / VIEWPORT_SIDE) * 533, 6);
    expect(onConfirmed.mock.calls[0][0]).toEqual(crop(container));
  });

  it('closes on Cancel and on Escape', () => {
    const container = opened();

    fireEvent.click(button(container, 'Cancel')!);
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClosed).toHaveBeenCalledTimes(2);
  });

  /** A click that misses the card by a pixel would otherwise throw the placed crop away. */
  it('stays open on a click beside it', () => {
    const container = opened();

    const overlay = container.querySelector('[data-slot="dialog-overlay"]')!;
    fireEvent.pointerDown(overlay);
    fireEvent.mouseDown(overlay);
    fireEvent.click(overlay);

    expect(onClosed).not.toHaveBeenCalled();
  });

  /** A file that claimed to be a JPEG and is not gets this far, and only the browser can tell. */
  it('reports a file the browser cannot draw', () => {
    const { container } = render();

    fireEvent.error(picture(container));

    expect(onUnreadable).toHaveBeenCalledTimes(1);
  });

  it('reports a picture the browser read as no pixels at all', () => {
    const { container } = render();

    load(container, { width: 0, height: 0 });

    expect(onUnreadable).toHaveBeenCalledTimes(1);
    expect(crop(container)).toBeNull();
  });

  it('says it is saving and takes no second press while the page uploads', () => {
    const { container } = render({ saving: true });

    expect(button(container, 'Cancel')?.disabled).toEqual(true);
    expect(container.textContent).toContain('Saving');
  });

  it('carries the reason the upload failed, so the placing is not lost with it', () => {
    const { container } = render({ saveError: "Couldn't save your picture." });

    expect(container.querySelector('[data-slot="field-error"]')?.textContent).toContain(
      "Couldn't save your picture.",
    );
  });

  it('lets go of the blob URL when it closes', () => {
    const view = render();
    load(view.container, PHOTO);

    view.unmount();

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:picture');
  });

  // Not in Angular's spec: the wheel, which zooms in place of the page scrolling.
  it('zooms on the wheel instead of scrolling the page', () => {
    const container = opened();
    const wheel = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });

    act(() => {
      container.querySelector('.viewport')!.dispatchEvent(wheel);
    });

    expect(wheel.defaultPrevented).toBe(true);
    expect(crop(container)?.side).toBeCloseTo(533 / Math.exp(100 / 400), 6);
  });
});
