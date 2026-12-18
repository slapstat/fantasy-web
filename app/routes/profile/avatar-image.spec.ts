import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVATAR_SIDE } from '../../../src/app/models/avatar-crop';
import { prepareAvatarImage } from '../../../src/app/services/avatar-image';

/**
 * What the profile page uploads, pinned (`src/app/services/avatar-image.ts`, shared with
 * Angular's `AvatarImageService`): jsdom has no decoder and no canvas, so both are stand-ins that
 * record what the code asked of them, and the blob is the one the canvas was asked to encode.
 */
describe('prepareAvatarImage', () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'me.jpg', { type: 'image/jpeg' });
  const close = vi.fn();
  const drawn: {
    canvas?: HTMLCanvasElement;
    fill?: string;
    fillRect?: number[];
    draw?: unknown[];
  } = {};
  let encoded: { type?: string; quality?: unknown } = {};

  beforeEach(() => {
    close.mockReset();
    encoded = {};
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.resolve({ width: 800, height: 533, close })),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      drawn.canvas = this;
      const context = {
        fillStyle: '',
        fillRect: (...area: number[]) => {
          drawn.fill = context.fillStyle;
          drawn.fillRect = area;
        },
        drawImage: (...args: unknown[]) => (drawn.draw = args),
      };
      return context as unknown as CanvasRenderingContext2D;
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (callback: BlobCallback, type?: string, quality?: unknown) => {
        encoded = { type, quality };
        callback(new Blob([new Uint8Array(4)], { type }));
      },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('uploads a 256px square JPEG at 0.85, drawn from the square the user placed', async () => {
    const blob = await prepareAvatarImage(file, { x: 120, y: 0, side: 533 });

    expect(AVATAR_SIDE).toBe(256);
    expect(drawn.canvas?.width).toBe(256);
    expect(drawn.canvas?.height).toBe(256);
    expect(drawn.draw?.slice(1)).toEqual([120, 0, 533, 533, 0, 0, 256, 256]);
    expect(encoded).toEqual({ type: 'image/jpeg', quality: 0.85 });
    expect(blob.type).toBe('image/jpeg');
    expect(close).toHaveBeenCalledOnce();
  });

  it('fills the square white first, since a JPEG has no transparency', async () => {
    await prepareAvatarImage(file);

    expect(drawn.fill).toBe('#ffffff');
    expect(drawn.fillRect).toEqual([0, 0, 256, 256]);
  });

  it('takes the middle of the picture when no square was placed', async () => {
    await prepareAvatarImage(file);

    expect(drawn.draw?.slice(1, 5)).toEqual([133.5, 0, 533, 533]);
  });

  it('asks the browser to keep a phone photo the right way up', async () => {
    await prepareAvatarImage(file);

    expect(createImageBitmap).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
  });
});
