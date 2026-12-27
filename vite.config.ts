import { fileURLToPath } from 'node:url';
import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { environmentFile } from './scripts/environment-file.ts';
import { frontDoor } from './scripts/front-door.ts';

// React's build and dev server (docs/REACT-MIGRATION.md). Angular's builder does not read this
// file; `ng build` and `ng test` go on as before, and `ng serve` runs behind the front door.
export default defineConfig(({ mode }) => ({
  plugins: [
    environmentFile(),
    frontDoor({
      angularPort: Number(process.env['ANGULAR_PORT'] ?? 4201),
      configuration: mode === 'staging' ? 'staging' : undefined,
      angularUrl: process.env['ANGULAR_DEV_URL'],
    }),
    // The design system's (DESIGN.md): it reads the stylesheets that import Tailwind, and only those.
    tailwindcss(),
    reactRouter(),
  ],
  resolve: { alias: { '~': fileURLToPath(new URL('./app', import.meta.url)) } },
  // Staging's BFF allows requests from port 4200 alone, so that is the address to open.
  server: { port: Number(process.env['PORT'] ?? 4200), strictPort: true },
  // React's pages use the files of public/, which Angular's build carries and nginx serves.
  publicDir: false,
  build: {
    // Under a path of their own, which Angular's build never writes, so the two apps' files
    // cannot collide on the shared assets volume (publish-assets.sh) or in nginx.
    assetsDir: 'react-assets',
  },
}));
