import { describe, expect, it, vi } from 'vitest';
import { renderAt } from '../../testing/render-at';
import { ClassicLanding } from './classic-landing';

// Angular's classic-landing.spec.ts, its demo mocked as there.
vi.mock('./landing-demo/landing-demo', () => ({ LandingDemo: () => <app-landing-demo /> }));

describe('ClassicLanding', () => {
  it('is the page as it shipped before the rewrite, demo editor included', () => {
    const { container } = renderAt(<ClassicLanding />);

    expect(container.querySelector('h1')?.textContent).toContain('Prepare for the upcoming');
    expect(container.querySelector('app-landing-demo')).toBeTruthy();
  });
});
