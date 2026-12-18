import type { Config } from '@react-router/dev/config';
import { REACT_PRERENDERED } from './src/app/shared/react-prerendered';

// React's half of the app while it moves over from Angular one route at a time
// (docs/REACT-MIGRATION.md). Angular's builder does not read this file.
export default {
  // A static build nginx serves next to Angular's, as Angular's is: no server of our own.
  ssr: false,
  appDirectory: 'app',
  // Beside Angular's `dist/fantasy-web`, which `ng build` empties and recreates on its own.
  buildDirectory: 'dist/react',
  // Rendered into their own `<path>/index.html` when the app is built (react-prerendered.ts says
  // why). `/` is not in the list: it is Angular's, so React's page for every other route stays
  // `index.html` (React Router writes `__spa-fallback.html` only when `/` is prerendered).
  // render-nginx-routes.ts serves each route the file it has.
  prerender: [...REACT_PRERENDERED],
} satisfies Config;
