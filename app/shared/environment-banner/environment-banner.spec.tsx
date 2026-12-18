import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WithQueryClient } from '../../testing/with-query-client';
import EnvironmentBanner, { labelOf, type ServiceVersion } from './environment-banner';

const mockVersions: ServiceVersion[] = [
  { name: 'fantasy-web', up: true, version: 'local' },
  { name: 'fantasy-bff', up: true, version: '0.1.5' },
  { name: 'fantasy-db-service', up: false },
];

function renderBanner(environmentName: string, version = '') {
  const getVersions = vi.fn(() => Promise.resolve(mockVersions));
  const { container } = render(
    <WithQueryClient>
      <EnvironmentBanner
        environmentName={environmentName}
        version={version}
        getVersions={getVersions}
      />
    </WithQueryClient>,
  );
  return { container, getVersions };
}

describe('EnvironmentBanner', () => {
  it('renders the staging banner with an uppercased label and version', () => {
    const { container } = renderBanner('staging', '0.1.5');
    const banner = container.querySelector('.env-banner');

    expect(banner).not.toBeNull();
    expect(banner?.textContent?.trim()).toEqual('STAGING · v0.1.5');
  });

  it('shows the env name alone when no version is provided', () => {
    const { container } = renderBanner('staging');

    expect(container.querySelector('.env-banner')?.textContent?.trim()).toEqual('STAGING');
  });

  it('leaves non-numeric version labels untouched', () => {
    expect(labelOf('staging', 'local')).toEqual('STAGING · local');
  });

  it('renders nothing outside staging', () => {
    expect(renderBanner('production', '0.1.5').container.querySelector('.env-banner')).toBeNull();
    expect(renderBanner('development').container.querySelector('.env-banner')).toBeNull();
  });

  it('keeps the version panel closed until the banner is clicked', () => {
    const { container, getVersions } = renderBanner('staging', 'local');

    expect(container.querySelector('.version-panel')).toBeNull();
    expect(getVersions).not.toHaveBeenCalled();
  });

  it('opens a version panel listing every service when the banner is clicked', async () => {
    const { container } = renderBanner('staging', 'local');

    await userEvent.click(screen.getByRole('button', { name: 'STAGING · local' }));

    await waitFor(() => expect(container.querySelectorAll('.version-row')).toHaveLength(3));
    const rows = container.querySelectorAll('.version-row');
    expect(rows[0].textContent).toContain('fantasy-web');
    expect(rows[0].textContent).toContain('local');
    expect(rows[2].querySelector('.version-value')?.textContent).toBe('—');
    expect(container.querySelector('.version-dot.down')).not.toBeNull();
  });

  it('reads the versions afresh each time the panel opens', async () => {
    const { container, getVersions } = renderBanner('staging', 'local');
    const banner = screen.getByRole('button', { name: 'STAGING · local' });

    await userEvent.click(banner);
    await waitFor(() => expect(container.querySelectorAll('.version-row')).toHaveLength(3));
    await userEvent.click(banner);
    expect(container.querySelector('.version-panel')).toBeNull();
    const answer = Promise.withResolvers<ServiceVersion[]>();
    getVersions.mockReturnValueOnce(answer.promise);
    await userEvent.click(banner);

    expect(getVersions).toHaveBeenCalledTimes(2);
    expect(container.querySelector('.version-row')).toBeNull();
    expect(container.querySelector('.version-status app-loading-indicator')).not.toBeNull();
    answer.resolve(mockVersions.slice(0, 1));
    await waitFor(() => expect(container.querySelectorAll('.version-row')).toHaveLength(1));
  });
});
