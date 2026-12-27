// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The theme's roles, read from the stylesheet itself: `--primary: #1c5fd4`. */
const theme = readFileSync('app/styles.css', 'utf8');
const roles = new Map(
  [...theme.matchAll(/^ {2}--([a-z-]+): (#[0-9a-f]{6});/gm)].map((match) => [match[1], match[2]]),
);

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

/** WCAG 2.2: 4.5:1 for text, 3:1 for the edge of a control and for the focus ring. */
const TEXT = 4.5;
const EDGE = 3;

const GROUNDS = ['background', 'card', 'muted', 'accent'];
const INKS = ['foreground', 'muted-foreground', 'primary', 'destructive', 'success', 'warning'];
const ON_THEIR_PALE_GROUND = [
  'destructive',
  'success',
  'warning',
  'value',
  'pos-c',
  'pos-lw',
  'pos-rw',
  'pos-d',
  'pos-g',
  'pos-flex',
];

const PAIRS: readonly (readonly [ink: string, ground: string, least: number])[] = [
  ...GROUNDS.flatMap((ground) => [...INKS, 'value'].map((ink) => [ink, ground, TEXT] as const)),
  ...['background', 'card', 'muted'].flatMap((ground) =>
    ['input', 'ring'].map((edge) => [edge, ground, EDGE] as const),
  ),
  ...ON_THEIR_PALE_GROUND.map((ink) => [ink, `${ink}-subtle`, TEXT] as const),
  // An alert's text, which is the page's own ink
  ...['destructive-subtle', 'success-subtle', 'warning-subtle', 'value-subtle'].map(
    (ground) => ['foreground', ground, TEXT] as const,
  ),
  ['card-foreground', 'card', TEXT],
  ['popover-foreground', 'popover', TEXT],
  ['secondary-foreground', 'secondary', TEXT],
  ['accent-foreground', 'accent', TEXT],
  ['primary-foreground', 'primary', TEXT],
  ['primary-foreground', 'primary-hover', TEXT],
  ['primary-foreground', 'destructive', TEXT],
  ['band-foreground', 'band', TEXT],
  ['band-muted', 'band', TEXT],
];

describe('the theme', () => {
  it('measures contrast as WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  it.each(PAIRS)('reads: %s on %s', (ink, ground, least) => {
    const [front, back] = [roles.get(ink), roles.get(ground)];
    if (!front || !back) {
      throw new Error(`app/styles.css has no ${front ? ground : ink} as a hex colour`);
    }
    expect(contrast(front, back)).toBeGreaterThanOrEqual(least);
  });
});
