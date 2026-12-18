import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WithQueryClient } from '../../testing/with-query-client';
import { LazyEnvironmentBanner } from './lazy-environment-banner';

const noVersions = () => Promise.resolve([]);

describe('LazyEnvironmentBanner', () => {
  it('draws the banner on staging', async () => {
    render(
      <WithQueryClient>
        <LazyEnvironmentBanner environmentName="staging" version="1.2.3" getVersions={noVersions} />
      </WithQueryClient>,
    );

    // The banner's module loads on demand, which under a full run's load can take a while.
    const banner = await screen.findByRole('button', {}, { timeout: 10_000 });

    expect(banner.textContent).toContain('STAGING · v1.2.3');
  });

  it('never loads it in production', async () => {
    const { container } = render(
      <LazyEnvironmentBanner environmentName="production" version="1.2.3" />,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.innerHTML).toBe('<app-lazy-environment-banner></app-lazy-environment-banner>');
  });

  // Angular's @defer renders its placeholder on the server, and React hydrates what it rendered.
  it('leaves the banner out of a page rendered at build time, even on staging', () => {
    expect(renderToString(<LazyEnvironmentBanner environmentName="staging" />)).toBe(
      '<app-lazy-environment-banner></app-lazy-environment-banner>',
    );
  });
});
