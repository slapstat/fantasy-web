import type { Config } from '@react-router/dev/config';

// React's half of the app while it moves over from Angular one route at a time
// (docs/REACT-MIGRATION.md). Angular's builder does not read this file.
export default {
  // A static build nginx serves next to Angular's, as Angular's is: no server of our own.
  ssr: false,
  appDirectory: 'app',
  // Beside Angular's `dist/fantasy-web`, which `ng build` empties and recreates on its own.
  buildDirectory: 'dist/react',
} satisfies Config;
