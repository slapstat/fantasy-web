import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { environment } from '../../../src/environments/environment';
import type { components } from '../../api/schema';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';
import { moduleClasses } from '../class-names';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { Tooltip } from '../tooltip/tooltip';
import styles from './environment-banner.module.css';

const cx = moduleClasses(styles);

export type ServiceVersion = components['schemas']['ServiceVersion'];

export interface EnvironmentBannerProps {
  readonly environmentName: string;
  readonly version?: string;
  /** Every service's version, this web build's first; the BFF's, unless a spec stands in for it. */
  readonly getVersions?: () => Promise<ServiceVersion[]>;
}

/**
 * The strip that says a build is staging, with its version: Angular's `<app-environment-banner>`.
 * A click opens a panel listing every service's version, read afresh each time it opens.
 */
function Banner({
  environmentName,
  version = '',
  getVersions = getServiceVersions,
}: EnvironmentBannerProps) {
  const [open, setOpen] = useState(false);
  // Each opening is a read of its own, as Angular's resource reloads when the panel opens.
  const [opening, setOpening] = useState(0);
  if (environmentName !== 'staging') {
    return null;
  }
  return (
    <div className={cx('env-banner-wrap')}>
      <button
        type="button"
        className={cx('env-banner', open && 'open')}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (!open) {
            setOpening(opening + 1);
          }
          setOpen(!open);
        }}
      >
        {labelOf(environmentName, version)}
      </button>
      {open && <VersionPanel opening={opening} getVersions={getVersions} />}
    </div>
  );
}

/** `STAGING · v1.2.3`; a version that does not start with a digit is shown as it is. */
export function labelOf(environmentName: string, version: string): string {
  const name = environmentName.toUpperCase();
  const trimmedVersion = version.trim();
  if (!trimmedVersion) {
    return name;
  }
  const formattedVersion = /^\d/.test(trimmedVersion) ? `v${trimmedVersion}` : trimmedVersion;
  return `${name} · ${formattedVersion}`;
}

/** GET /api/v1/versions, with this web build in front (Angular's `VersionService`). */
export async function getServiceVersions(): Promise<ServiceVersion[]> {
  const response = await unwrap(api.GET('/api/v1/versions'));
  return [{ name: 'fantasy-web', up: true, version: environment.version }, ...response.services];
}

/** Mounted only while the panel is open; each opening reads anew, and forgets it once closed. */
function VersionPanel({
  opening,
  getVersions,
}: {
  readonly opening: number;
  readonly getVersions: () => Promise<ServiceVersion[]>;
}) {
  const versions = useQuery({ queryKey: ['versions', opening], queryFn: getVersions, gcTime: 0 });
  let content;
  if (versions.isPending) {
    content = (
      <p className={cx('version-status')}>
        <LoadingIndicator variant="inline" label="Loading versions" />
      </p>
    );
  } else if (versions.isError) {
    content = <p className={cx('version-status')}>Could not load versions</p>;
  } else {
    content = (
      <ul className={cx('version-list')}>
        {versions.data.map((service) => (
          <li key={service.name} className={cx('version-row')}>
            <Tooltip text={service.up ? 'Reachable' : 'Unreachable'}>
              <span className={cx('version-dot', service.up && 'up', !service.up && 'down')}></span>
            </Tooltip>
            <span className={cx('version-name')}>{service.name}</span>
            <span className={cx('version-value')}>{service.version ?? '—'}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className={cx('version-panel')} role="dialog" aria-label="Service versions">
      {content}
    </div>
  );
}

/** Angular's `<app-environment-banner>` element, with the strip in it on staging. */
export default function EnvironmentBanner(props: EnvironmentBannerProps) {
  return (
    <app-environment-banner>
      <Banner {...props} />
    </app-environment-banner>
  );
}
