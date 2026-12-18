import * as ngIcons from '@ng-icons/lucide';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import angularIcon from '../../../src/app/shared/icon/icon.ts?raw';
import { Icon, ICON_NAMES, type IconName, type IconProps } from './icon';

const SVG_NS = 'http://www.w3.org/2000/svg';

const draw = (props: IconProps) => render(<Icon {...props} />).container;

const cssSize = (props: IconProps) =>
  draw(props).querySelector<HTMLElement>('ng-icon')!.style.getPropertyValue('--ng-icon__size');

/** Angular's map, name to `@ng-icons/lucide` export, read from icon.ts itself. */
const ANGULAR_ICONS = new Map(
  [...angularIcon.matchAll(/^ +'?([a-z0-9-]+)'?: (lucide[A-Za-z0-9]+),$/gm)].map((match) => [
    match[1],
    match[2],
  ]),
);

/** A drawing's shapes, each as its tag and its attributes in order, so markup style cannot differ. */
function shapes(svg: string): string[] {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return [...doc.documentElement.children].map((shape) =>
    [
      shape.tagName,
      ...[...shape.attributes]
        .map(({ name, value }) => `${name}=${value}`)
        .toSorted((a, b) => a.localeCompare(b)),
    ].join(' '),
  );
}

describe('Icon', () => {
  it.each(ICON_NAMES)('draws %s', (name) => {
    const svg = draw({ name }).querySelector('svg');

    expect(svg).not.toBeNull();
    // A name mapped to something that is not a drawing renders an empty box, which on a screen
    // reads as a spacing bug rather than a missing icon. Every icon has at least one shape.
    expect(svg!.children.length).toBeGreaterThan(0);
  });

  it('maps every name to a different drawing', () => {
    // Two names on one drawing is a copy-paste slip in the map, and nothing else would notice it.
    const drawings = new Set(
      ICON_NAMES.map((name) => draw({ name }).querySelector('svg')!.innerHTML),
    );

    expect(drawings.size).toBe(ICON_NAMES.length);
  });

  it('lands the drawing in the SVG namespace, not the HTML one', () => {
    const svg = draw({ name: 'info' }).querySelector('svg')!;

    expect(svg.namespaceURI).toBe(SVG_NS);
    for (const shape of Array.from(svg.children)) {
      expect(shape.namespaceURI).toBe(SVG_NS);
    }
  });

  it('holds every icon to the one spec', () => {
    for (const name of ICON_NAMES) {
      const root = draw({ name });
      const svg = root.querySelector('svg')!;
      const ngIcon = root.querySelector<HTMLElement>('ng-icon')!;

      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(svg.getAttribute('fill')).toBe('none');
      expect(svg.getAttribute('stroke')).toBe('currentColor');
      expect(svg.getAttribute('stroke-linecap')).toBe('round');
      expect(svg.getAttribute('stroke-linejoin')).toBe('round');
      // Lucide's weight is 2 unless the host overrides it, and nothing here ever does.
      expect(svg.getAttribute('style')).toContain('var(--ng-icon__stroke-width, 2)');
      expect(ngIcon.style.getPropertyValue('--ng-icon__stroke-width')).toBe('');
      // An icon never carries the accessible name: that belongs on the control around it.
      expect(ngIcon.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('sizes in pixels from a number, defaulting to 16', () => {
    expect(cssSize({ name: 'check' })).toBe('16px');
    expect(cssSize({ name: 'check', size: 48 })).toBe('48px');
  });

  it('takes a CSS length, so an icon can scale with the text around it', () => {
    expect(cssSize({ name: 'lock', size: '0.85em' })).toBe('0.85em');
  });

  it('draws nothing, and says nothing, for a name it does not know', () => {
    // Reachable only from JavaScript that skipped the type. It must degrade to an empty box, not
    // throw inside whatever screen rendered it, and not warn on every render either.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const root = draw({ name: 'not-an-icon' as IconName });

    expect(root.querySelector('svg')).toBeNull();
    expect(root.querySelector('ng-icon')).not.toBeNull();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("renders Angular's elements around the drawing, which stylesheets select by name", () => {
    const root = draw({ name: 'mail', className: 'unverified-banner__icon' });
    const host = root.firstElementChild!;

    expect(host.tagName).toBe('APP-ICON');
    expect(host.classList).toContain('unverified-banner__icon');
    expect(host.firstElementChild!.tagName).toBe('NG-ICON');
    expect(host.firstElementChild!.getAttribute('role')).toBe('img');
  });

  // The port's own check: lucide-react redraws icons between versions (the trophy, the trash and
  // the calendar changed after the one pinned in package.json), so a version bump that changes a
  // drawing fails here rather than on somebody's screen.
  it("has Angular's names, each drawn as `@ng-icons/lucide` draws it", () => {
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect([...ANGULAR_ICONS.keys()].toSorted(byName)).toEqual([...ICON_NAMES].toSorted(byName));
    for (const name of ICON_NAMES) {
      const angular = (ngIcons as Record<string, string>)[ANGULAR_ICONS.get(name)!];
      const react = draw({ name }).querySelector('svg')!.outerHTML;

      expect(shapes(react), name).toEqual(shapes(angular));
    }
  });
});
