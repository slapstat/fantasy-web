import { describe, expect, it, vi } from 'vitest';
import { environment } from '../../src/environments/environment';
import { HttpError } from '../http/http-error';
import { buildFlags } from './build-flags';
import { createFeatures, type Features, NO_FEATURES } from './features';

const served: Features = { ...NO_FEATURES, aiProjection: true, playerScout: true };

describe('the runtime flags', () => {
  it('are all off, and unsettled, until the answer lands', () => {
    const features = createFeatures(() => new Promise(() => undefined));

    expect(features.snapshot.get()).toEqual({ settled: false, flags: NO_FEATURES });
  });

  it('are what the BFF says once it answers', async () => {
    const features = createFeatures(async () => served);

    await features.load();

    expect(features.snapshot.get()).toEqual({ settled: true, flags: served });
  });

  it('are read once per page load however often they are asked for', async () => {
    const read = vi.fn(async () => served);
    const features = createFeatures(read);

    await Promise.all([features.load(), features.load()]);
    await features.load();

    expect(read).toHaveBeenCalledTimes(1);
  });

  // An unreachable server would refuse every feature anyway; each page shows the outage itself.
  it('stay off, and settle, when the read fails', async () => {
    const features = createFeatures(async () => {
      throw new HttpError(503, '/api/v1/features');
    });

    await features.load();

    expect(features.snapshot.get()).toEqual({ settled: true, flags: NO_FEATURES });
  });
});

describe('the build flags', () => {
  it("come from the environment file Angular's build reads", () => {
    for (const [name, value] of Object.entries(buildFlags)) {
      expect(environment[name as keyof typeof environment], name).toEqual(value);
    }
  });

  it('leave out only the settings no page reads: addresses, reporting keys, the mode', () => {
    const named = new Set(Object.keys(buildFlags));
    const left = Object.keys(environment).filter((name) => !named.has(name));

    expect(left.toSorted((a, b) => a.localeCompare(b))).toEqual([
      'apiUrl',
      'posthogKey',
      'production',
      'rootUrl',
      'sentryDsn',
    ]);
  });
});
