import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { hasHeadshots, PlayerHeadshot } from './player-headshot';

describe('hasHeadshots', () => {
  it('is true once any player has a picture, however many do not', () => {
    expect(hasHeadshots([{}, { headshot: null }, { headshot: 'https://cdn.test/a.png' }])).toBe(
      true,
    );
  });

  // What every list looks like while the BFF has player pictures switched off.
  it('is false when no player has one', () => {
    expect(hasHeadshots([{}, { headshot: null }, { headshot: '' }])).toBe(false);
  });

  it('is false for an empty list', () => {
    expect(hasHeadshots([])).toBe(false);
  });
});

describe('PlayerHeadshot', () => {
  const draw = (src: string | undefined, name: string) => {
    const view = render(<PlayerHeadshot src={src} name={name} />);
    return {
      ...view,
      image: () => view.container.querySelector('img'),
      redraw: (nextSrc: string | undefined, nextName: string) =>
        view.rerender(<PlayerHeadshot src={nextSrc} name={nextName} />),
    };
  };

  it('shows the picture when there is one', () => {
    const { image } = draw('https://cdn.test/mcdavid.png', 'Connor McDavid');

    expect(image()?.getAttribute('src')).toEqual('https://cdn.test/mcdavid.png');
    expect(image()?.getAttribute('alt')).toEqual('Connor McDavid');
  });

  it('shows initials when there is no picture', () => {
    const { image, container } = draw(undefined, 'Connor McDavid');

    expect(image()).toBeNull();
    expect(container.textContent.trim()).toEqual('CM');
  });

  it('falls back to initials when the picture fails to load', () => {
    const { image, container } = draw('https://cdn.test/gone.png', 'Igor Shesterkin');

    fireEvent.error(image()!);

    expect(image()).toBeNull();
    expect(container.textContent.trim()).toEqual('IS');
  });

  // The rows are recycled down a long table: a row that once failed must not keep showing
  // initials for the next player it draws.
  it('tries again when it is handed a different player', () => {
    const { image, redraw } = draw('https://cdn.test/gone.png', 'Igor Shesterkin');
    fireEvent.error(image()!);

    redraw('https://cdn.test/mcdavid.png', 'Connor McDavid');

    expect(image()?.getAttribute('src')).toEqual('https://cdn.test/mcdavid.png');
  });

  it('copes with a single-word name', () => {
    const { container } = draw(undefined, 'Ovechkin');

    expect(container.textContent.trim()).toEqual('O');
  });

  it('calls a picture out by its own alt where it is given one', () => {
    const view = render(
      <PlayerHeadshot src="https://cdn.test/a.png" name="Connor McDavid" alt="" />,
    );

    expect(view.container.querySelector('img')!.getAttribute('alt')).toEqual('');
  });
  it('wears the classes the page gives it, beside its own', () => {
    const view = render(<PlayerHeadshot name="Connor McDavid" className="row-headshot" />);

    const host = view.container.querySelector('app-player-headshot')!;
    expect(host.classList.contains('row-headshot')).toBe(true);
    expect(host.classList.length).toBe(2);
  });
});
