import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// React's specs, and those of the scripts that build and route it. Angular's run through
// `ng test`, which finds only `src/**/*.spec.ts`.
export default defineConfig({
  resolve: { alias: { '~': fileURLToPath(new URL('./app', import.meta.url)) } },
  test: {
    include: ['app/**/*.spec.{ts,tsx}', 'scripts/**/*.spec.ts'],
    environment: 'jsdom',
    setupFiles: ['app/test-setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
