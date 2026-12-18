import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TeamLogo, teamLogoUrl } from './team-logo';

// Angular's team-logo.spec.ts, case for case.

describe('teamLogoUrl', () => {
  it("points at the NHL's crest under the club's own spelling, whatever the platform's", () => {
    expect(teamLogoUrl('EDM')).toBe('https://assets.nhle.com/logos/nhl/svg/EDM_light.svg');
    expect(teamLogoUrl('TB')).toBe('https://assets.nhle.com/logos/nhl/svg/TBL_light.svg');
    expect(teamLogoUrl('utah')).toBe('https://assets.nhle.com/logos/nhl/svg/UTA_light.svg');
  });

  it('is nothing for no club', () => {
    expect(teamLogoUrl(undefined)).toBeUndefined();
    expect(teamLogoUrl('  ')).toBeUndefined();
  });
});

describe('TeamLogo', () => {
  const draw = (team: string | undefined, alt?: string) => {
    const view = render(<TeamLogo team={team} alt={alt} />);
    return {
      ...view,
      image: () => view.container.querySelector('img'),
      redraw: (next: string | undefined) => view.rerender(<TeamLogo team={next} alt={alt} />),
    };
  };

  it('draws the crest, decorative beside the written club', () => {
    const { image } = draw('EDM');

    expect(image()?.getAttribute('src')).toBe(
      'https://assets.nhle.com/logos/nhl/svg/EDM_light.svg',
    );
    expect(image()?.getAttribute('alt')).toBe('');
  });

  it('names the club when told what the crest stands for', () => {
    const { image } = draw('EDM', 'Edmonton Oilers');

    expect(image()?.getAttribute('alt')).toBe('Edmonton Oilers');
  });

  it('shows the abbreviation in a badge when the crest fails to load', () => {
    const { image, container } = draw('EDM');

    fireEvent.error(image()!);

    expect(image()).toBeNull();
    expect(container.textContent.trim()).toBe('EDM');
    expect(container.querySelector('.badge')?.getAttribute('aria-hidden')).toBe('true');
  });

  // The crests are recycled down a long table: a row whose crest once failed must not keep
  // showing a badge for the next club it draws.
  it('tries again when it is handed a different club', () => {
    const { image, redraw } = draw('EDM');
    fireEvent.error(image()!);

    redraw('CGY');

    expect(image()?.getAttribute('src')).toBe(
      'https://assets.nhle.com/logos/nhl/svg/CGY_light.svg',
    );
  });

  it('shows an empty badge for no club at all', () => {
    const { image, container } = draw(undefined);

    expect(image()).toBeNull();
    expect(container.querySelector('.badge')).not.toBeNull();
  });
});
