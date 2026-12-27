import { afterEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../src/environments/environment';
import { renderAt } from '../../testing/render-at';
import { NewLanding } from './new-landing';

// Angular's landing.spec.ts, case for case, its demo and lineup card mocked as there.
vi.mock('./landing-demo/landing-demo', () => ({ LandingDemo: () => <app-landing-demo /> }));
vi.mock('./landing-lineup/landing-lineup', () => ({ LandingLineup: () => <app-landing-lineup /> }));

describe('NewLanding', () => {
  const originalWhosHot = environment.whosHotEnabled;
  const originalEspn = environment.espnLeaguesEnabled;

  afterEach(() => {
    environment.whosHotEnabled = originalWhosHot;
    environment.espnLeaguesEnabled = originalEspn;
  });

  const render = (aiProjection = true) =>
    renderAt(<NewLanding aiProjectionServed={aiProjection} />).container;
  const texts = (el: HTMLElement, selector: string) =>
    Array.from(el.querySelectorAll(selector)).map((each) => each.textContent?.trim());

  it('leads with the scoring and the lineup, and never with a season', () => {
    const el = render();
    const text = el.textContent ?? '';

    expect(el.querySelector('h1')?.textContent).toContain('Your best lineup');
    expect(el.querySelector('app-landing-lineup')).toBeTruthy();
    // The page once named the season in its headline and went stale two weeks into it.
    expect(text).not.toMatch(/20\d\d-\d\d/);
    expect(text).not.toMatch(/upcoming|season is on|next NHL/i);
  });

  it('shows the in-season tools as panels, the editor and the draft tools', () => {
    environment.whosHotEnabled = true;
    environment.espnLeaguesEnabled = true;
    const el = render();

    expect(texts(el, '.lp-stage-title')).toEqual([
      'Streamer Planner',
      "Who's Hot",
      'Team Power Rankings',
    ]);
    expect(el.querySelector('#editor app-landing-demo')).toBeTruthy();
    expect(texts(el, '.lp-draft-title')).toEqual([
      'Import your Yahoo or ESPN league',
      'Draft Mode',
      'Share with your league',
    ]);
    const jumps = Array.from(el.querySelectorAll('.lp-jump-link')).map((a) =>
      a.getAttribute('href'),
    );
    expect(jumps).toEqual(['#streamer-planner', '#whos-hot', '#team-power-rankings']);
  });

  it("drops Who's Hot when the build switches the page off", () => {
    environment.whosHotEnabled = false;
    const el = render();

    expect(el.querySelector('#whos-hot')).toBeNull();
    expect(el.textContent).not.toContain("Who's Hot");
  });

  it('sells Premium only where the BFF serves the AI projection', () => {
    expect(render(true).querySelector('.lp-premium')).toBeTruthy();
    expect(render(false).querySelector('.lp-premium')).toBeNull();
  });

  it('labels every example panel as one', () => {
    environment.whosHotEnabled = true;
    const el = render();

    expect(el.querySelectorAll('.lp-panel').length).toBe(3);
    expect(el.querySelectorAll('.lp-panel .lp-example').length).toBe(3);
  });
});
