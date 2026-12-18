import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  type AvatarCrop,
  centredCrop,
  type ImageSize,
  maxZoom as maxZoomOf,
  moveCrop,
  zoomCrop,
  zoomOf,
} from '../../../src/app/models/avatar-crop';
import { moduleClasses } from '../../shared/class-names';
import { Dialog } from '../../shared/dialog/dialog';
import { Icon } from '../../shared/icon/icon';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import styles from './avatar-crop-dialog.module.css';

const cx = moduleClasses(styles);

/** How far an arrow key drags the picture, as a share of the viewport's side. */
const KEY_STEP = 0.04;

/** What a wheel notch is worth in zoom. A notch reports 100 or so, and 120 on Windows. */
const WHEEL_STEP = 400;

export interface AvatarCropDialogProps {
  /** The file the user picked. Shown from a blob URL; never uploaded as it is. */
  readonly file: File;
  /** Set by the page while it uploads the crop, so the dialog can hold still and say so. */
  readonly saving?: boolean;
  /** Why the page could not save it, shown beside the button that tried. */
  readonly saveError?: string | null;
  readonly onClosed: () => void;
  /** The browser could not show the file, so the page words it and closes the dialog. */
  readonly onUnreadable: () => void;
  readonly onConfirmed: (crop: AvatarCrop) => void;
}

/**
 * Where the square that becomes the profile picture sits on the picked file: Angular's
 * `<app-avatar-crop-dialog>`, whose comment says why it exists. The picture sits behind a
 * circular hole, is dragged (or moved with the arrow keys) into place and zoomed (the slider, or
 * the wheel), and only what shows through the hole is saved. The state is the crop in the
 * picture's own pixels (`models/avatar-crop.ts`), so what is dragged is what gets saved. Escape
 * closes it, anywhere on the page.
 */
export function AvatarCropDialog({
  file,
  saving = false,
  saveError = null,
  onClosed,
  onUnreadable,
  onConfirmed,
}: AvatarCropDialogProps) {
  // The picture first given, as ngOnInit reads it once: a second one picked (by keyboard, past
  // the open dialog) is what the page saves, cropped by this one's square. A quirk kept.
  const [shownFile] = useState(file);
  const [source, setSource] = useState<string | null>(null);
  const [crop, setCrop] = useState<AvatarCrop | null>(null);
  const [size, setSize] = useState<ImageSize | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  /** The pointer dragging the picture, of however many are on the screen. */
  const dragging = useRef<number | null>(null);
  const lastPoint = useRef({ x: 0, y: 0 });

  // Created before the first paint and revoked when the dialog goes, as ngOnInit and ngOnDestroy
  // do it. The URL is a resource outside React with a lifetime of its own, so it is made and let
  // go in the effect and handed to the render as state: made during the render instead, Strict
  // Mode's second mount would draw a URL its first cleanup had already revoked.
  useLayoutEffect(() => {
    const url = URL.createObjectURL(shownFile);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is only known here
    setSource(url);
    return () => URL.revokeObjectURL(url);
  }, [shownFile]);

  const zoom = crop && size ? zoomOf(crop, size) : 1;
  const maxZoom = size ? maxZoomOf(size) : 1;
  /** A picture no larger than the square we save has no room to be zoomed into. */
  const canZoom = maxZoom > 1;

  /**
   * Where the picture sits behind the hole, as a share of the viewport: the square fills the
   * viewport, so the whole picture is as many viewport-widths across as it is squares. Kept in per
   * cent so nothing has to be measured to draw it, at whatever size the viewport happens to be.
   */
  const pictureStyle =
    crop && size
      ? {
          width: `${(size.width / crop.side) * 100}%`,
          height: `${(size.height / crop.side) * 100}%`,
          left: `${(-crop.x / crop.side) * 100}%`,
          top: `${(-crop.y / crop.side) * 100}%`,
        }
      : undefined;

  /**
   * The picture's size comes from the `<img>` showing it rather than from a second decode: both
   * the element and `createImageBitmap` report an EXIF-rotated photo at its rotated size, and the
   * save clamps the crop against its own decode regardless.
   */
  const onLoad = (image: HTMLImageElement) => {
    const loaded: ImageSize = { width: image.naturalWidth, height: image.naturalHeight };
    if (!loaded.width || !loaded.height) {
      onUnreadable();
      return;
    }
    setSize(loaded);
    setCrop(centredCrop(loaded));
  };

  /**
   * A distance dragged on screen, in the picture's own pixels: one viewport side is one square.
   * Measured rather than assumed, since the stylesheet sizes the viewport and a narrow phone
   * shrinks it.
   */
  const movePicture = (dx: number, dy: number) => {
    const side = viewport.current?.getBoundingClientRect().width ?? 0;
    if (!crop || !size || !side) {
      return;
    }
    // The picture follows the drag, so the square travels the other way. From the square as the
    // last event left it, as Angular reads its signal: two moves before a render both count.
    setCrop((current) => {
      const perPixel = current ? current.side / side : 0;
      return current && moveCrop(current, size, -dx * perPixel, -dy * perPixel);
    });
  };

  /** Zooms to `zoomTo` of the square as it is now. */
  const zoomBy = (zoomTo: (current: AvatarCrop, size: ImageSize) => number) => {
    if (!crop || !size) {
      return;
    }
    setCrop((current) => {
      const next = current ? zoomTo(current, size) : NaN;
      return current && Number.isFinite(next) ? zoomCrop(current, size, next) : current;
    });
  };
  const setZoom = (next: number) => zoomBy(() => next);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current !== null || event.button !== 0 || !crop) {
      return;
    }
    dragging.current = event.pointerId;
    lastPoint.current = { x: event.clientX, y: event.clientY };
    // Capture keeps a drag alive past the edge of the viewport, which is where a drag that moves
    // the picture a long way ends up.
    viewport.current?.setPointerCapture?.(event.pointerId);
    // The default is deliberately left alone: preventing it takes the press's focus with it, and
    // the arrow keys only reach the viewport once it has focus.
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current !== event.pointerId) {
      return;
    }
    const dx = event.clientX - lastPoint.current.x;
    const dy = event.clientY - lastPoint.current.y;
    lastPoint.current = { x: event.clientX, y: event.clientY };
    movePicture(dx, dy);
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current !== event.pointerId) {
      return;
    }
    dragging.current = null;
    viewport.current?.releasePointerCapture?.(event.pointerId);
  };

  /**
   * The arrows move the picture, the way dragging it does: a press is a short drag, in the same
   * screen pixels, so both go through one conversion and both read the same way round.
   */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!crop) {
      return;
    }
    const step = (viewport.current?.getBoundingClientRect().width ?? 0) * KEY_STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (!move) {
      return;
    }
    event.preventDefault();
    movePicture(move[0], move[1]);
  };

  // React listens to `wheel` passively, where preventDefault is ignored and the page would scroll
  // under the zoom; Angular's `(wheel)` is an ordinary listener, so this one is too.
  const onWheel = (event: WheelEvent) => {
    if (!canZoom || !crop) {
      return;
    }
    event.preventDefault();
    const factor = Math.exp(-event.deltaY / WHEEL_STEP);
    zoomBy((current, imageSize) => zoomOf(current, imageSize) * factor);
  };
  const latestWheel = useRef(onWheel);
  useLayoutEffect(() => {
    latestWheel.current = onWheel;
  });
  useEffect(() => {
    const element = viewport.current;
    if (!element) {
      return undefined;
    }
    const listener = (event: WheelEvent) => latestWheel.current(event);
    element.addEventListener('wheel', listener);
    return () => element.removeEventListener('wheel', listener);
  }, []);

  /** Back to the square the dialog opened on. */
  const reset = () => {
    if (size) {
      setCrop(centredCrop(size));
    }
  };

  const confirm = () => {
    if (crop && !saving) {
      onConfirmed(crop);
    }
  };

  return (
    <app-avatar-crop-dialog>
      <Dialog
        labelledBy="avatar-crop-title"
        backdropClassName={cx('dialog-backdrop')}
        className={cx('dialog-card')}
        onEscape={onClosed}
      >
        <div className={cx('dialog-header')}>
          <h2 id="avatar-crop-title" className={cx('dialog-title')}>
            Position your picture
          </h2>
          <button
            type="button"
            className={cx('dialog-close')}
            aria-label="Close"
            onClick={onClosed}
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <p className={cx('dialog-body')}>Drag to set what the circle shows.</p>

        <div
          ref={viewport}
          className={cx('viewport')}
          tabIndex={0}
          role="group"
          aria-label="Your picture. Drag it, or use the arrow keys, to set what the circle shows."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onKeyDown={onKeyDown}
        >
          {source && (
            <img
              className={cx('picture')}
              src={source}
              style={pictureStyle}
              alt=""
              draggable="false"
              onLoad={(event) => onLoad(event.currentTarget)}
              onError={onUnreadable}
            />
          )}
          <div className={cx('mask')} aria-hidden="true"></div>
        </div>

        {canZoom && (
          <div className={cx('zoom-row')}>
            <label className={cx('zoom-label')} htmlFor="avatar-zoom">
              Zoom
            </label>
            <input
              id="avatar-zoom"
              className={cx('zoom-slider')}
              type="range"
              min="1"
              max={maxZoom}
              step="0.01"
              value={zoom}
              disabled={saving}
              onChange={(event) => setZoom(Number(event.target.value))}
            />
          </div>
        )}

        {saveError && (
          <p className={cx('field-error')} role="alert">
            {saveError}
          </p>
        )}

        <div className={cx('dialog-actions')}>
          <button
            type="button"
            className={cx('btn btn-secondary btn-sm reset-button')}
            disabled={saving || !crop}
            onClick={reset}
          >
            Reset
          </button>
          <button
            type="button"
            className={cx('btn btn-secondary btn-sm')}
            disabled={saving}
            onClick={onClosed}
          >
            Cancel
          </button>
          <button
            type="button"
            className={cx('btn btn-primary btn-sm')}
            disabled={saving || !crop}
            onClick={confirm}
          >
            {saving ? <LoadingIndicator variant="inline" label="Saving" /> : 'Save'}
          </button>
        </div>
      </Dialog>
    </app-avatar-crop-dialog>
  );
}
