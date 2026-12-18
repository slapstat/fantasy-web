import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { YahooMark } from './yahoo-mark';

// Angular's yahoo-mark.spec.ts, case for case.
describe('YahooMark', () => {
  const svgOf = (element: React.ReactElement) =>
    render(element).container.querySelector('svg') as SVGElement;

  it('draws the mark at the button scale by default', () => {
    const svg = svgOf(<YahooMark />);

    expect(svg.style.width).toEqual('0.85rem');
    expect(svg.style.height).toEqual('0.85rem');
  });

  it('draws it at the card scale when asked', () => {
    const svg = svgOf(<YahooMark size="1.15rem" />);

    expect(svg.style.width).toEqual('1.15rem');
  });

  /** The mark is Yahoo's purple wherever it sits; nothing on the component can recolour it. */
  it('is drawn in Yahoo purple only', () => {
    const svg = svgOf(<YahooMark />);

    expect(svg.classList.contains('mark')).toBe(true);
    // `mark` as written and as the CSS Module scoped it (`moduleClasses`), and nothing else.
    expect([...svg.classList].filter((name) => !name.includes('mark'))).toEqual([]);
  });

  /** The accessible name belongs to the control around it, as with every icon in the app. */
  it('is hidden from assistive technology', () => {
    const svg = svgOf(<YahooMark />);

    expect(svg.getAttribute('aria-hidden')).toEqual('true');
  });
});
