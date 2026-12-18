import type { Plugin } from 'vite';

/**
 * Angular's `fileReplacements` (angular.json) for React: the environment file each mode reads in
 * place of `environment.ts`. A production build reads `environment.prod.ts`, whose placeholders
 * the Dockerfile fills in, so both apps take their build-time settings and flags from the same
 * file, and check-build-placeholders.sh guards both. `--mode staging` reads the staging file,
 * as `ng serve --configuration staging` does.
 */
export const ENVIRONMENT_FILES: Readonly<Record<string, string>> = {
  production: 'environment.prod.ts',
  staging: 'environment.staging.ts',
};

export function environmentFile(): Plugin {
  let replacement: string | undefined;
  return {
    name: 'slapstat:environment-file',
    enforce: 'pre',
    configResolved(config) {
      replacement = ENVIRONMENT_FILES[config.mode];
    },
    async resolveId(source, importer, options) {
      if (!replacement || !/\/environments\/environment$/.test(source)) {
        return null;
      }
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved ? resolved.id.replace(/environment\.ts$/, replacement) : null;
    },
  };
}
