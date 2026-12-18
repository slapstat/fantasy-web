// @vitest-environment node
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ResolvedConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import { environmentFile } from './environment-file';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IMPORTER = resolve(ROOT, 'src/app/services/error-reporter.ts');

/** The file a module of the app gets for `../../environments/environment` in `mode`. */
async function environmentIn(mode: string, source = '../../environments/environment') {
  const plugin = environmentFile();
  (plugin.configResolved as (config: ResolvedConfig) => void)({ mode } as ResolvedConfig);
  const resolveId = plugin.resolveId as (
    this: unknown,
    source: string,
    importer: string,
    options: object,
  ) => Promise<string | null>;
  // Vite's own resolution, as far as this import needs it: the path, with `.ts` added.
  const context = {
    resolve: (from: string, importer: string) =>
      Promise.resolve({ id: `${resolve(dirname(importer), from)}.ts`.replaceAll('\\', '/') }),
  };
  const id = await resolveId.call(context, source, IMPORTER, {});
  return id?.slice(ROOT.replaceAll('\\', '/').length + 1) ?? null;
}

describe('environmentFile', () => {
  it("reads environment.prod.ts in a production build, as Angular's fileReplacements do", async () => {
    expect(await environmentIn('production')).toBe('src/environments/environment.prod.ts');
  });

  it('reads environment.staging.ts for npm run start:staging', async () => {
    expect(await environmentIn('staging')).toBe('src/environments/environment.staging.ts');
  });

  it('leaves environment.ts to development', async () => {
    expect(await environmentIn('development')).toBeNull();
  });

  it('leaves every other import alone', async () => {
    expect(await environmentIn('production', './environment-banner')).toBeNull();
  });

  it('names files that exist', () => {
    for (const file of ['environment.prod.ts', 'environment.staging.ts']) {
      expect(existsSync(resolve(ROOT, 'src/environments', file)), file).toBe(true);
    }
  });
});
