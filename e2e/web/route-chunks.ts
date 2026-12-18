import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * What each route costs to open, from a production build's esbuild metafile: the initial bundle
 * (what every page loads first), and per route the scripts its lazy component pulls in that the
 * initial bundle does not already hold. The figures in docs/REACT-MIGRATION.md ("Baselines")
 * come from here, and a wave's React route is held to its Angular route's figure.
 *
 *   npx ng build --stats-json --output-path=dist/stats-build
 *   node e2e/web/route-chunks.ts dist/stats-build/browser-stats.json
 *
 * Sizes are raw bytes in kB of 1000, as the CLI prints them. A chunk two routes share is counted
 * in each, since each pays for it when it is the first opened.
 */
interface Output {
  bytes: number;
  entryPoint?: string;
  imports: { path: string; kind: string }[];
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const statsFile = resolve(process.argv[2] ?? join(root, 'dist/stats-build/browser-stats.json'));
const outputs = (JSON.parse(readFileSync(statsFile, 'utf8')) as { outputs: Record<string, Output> })
  .outputs;

function closure(start: string): Set<string> {
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file) || !outputs[file]) {
      continue;
    }
    seen.add(file);
    for (const imported of outputs[file].imports) {
      if (imported.kind === 'import-statement') {
        queue.push(imported.path);
      }
    }
  }
  return seen;
}

const kB = (bytes: number): string => (bytes / 1000).toFixed(2);
const files = Object.keys(outputs).filter((file) => !file.endsWith('.map'));
const entryOf = (source: string): string | undefined =>
  files.find((file) => outputs[file].entryPoint === source);

const main = entryOf('src/main.ts');
if (!main) {
  throw new Error(`No src/main.ts entry in ${statsFile}: is it a browser build's metafile?`);
}
const initial = closure(main);
for (const file of files) {
  if (file.endsWith('.css') && outputs[file].entryPoint?.startsWith('angular:styles/global')) {
    initial.add(file);
  }
}
const initialBytes = [...initial].reduce((sum, file) => sum + outputs[file].bytes, 0);

// Every lazy component the route table names, with the paths that open it.
const table = readFileSync(join(root, 'src/app/app.routes.ts'), 'utf8');
const routes = new Map<string, string[]>();
let path: string | null = null;
for (const line of table.split('\n')) {
  const pathMatch = /path: '([^']*)'/.exec(line);
  if (pathMatch) {
    path = `/${pathMatch[1]}`;
  }
  const importMatch = /import\('\.\/([^']+)'\)/.exec(line);
  if (importMatch && path !== null) {
    const source = `src/app/${importMatch[1]}.ts`;
    routes.set(source, [...(routes.get(source) ?? []), path]);
  }
}

const rows = [...routes].map(([source, paths]) => {
  const entry = entryOf(source);
  const lazy = entry ? [...closure(entry)].filter((file) => !initial.has(file)) : [];
  return {
    component: source.replace('src/app/', ''),
    paths: [...new Set(paths)].join(', '),
    bytes: lazy.reduce((sum, file) => sum + outputs[file].bytes, 0),
    chunks: lazy.length,
  };
});

console.log(`Initial: ${kB(initialBytes)} kB in ${initial.size} files`);
console.log('');
console.log('| Route | Component | Lazy kB | Chunks |');
console.log('|---|---|---:|---:|');
for (const row of rows) {
  console.log(`| ${row.paths} | \`${row.component}\` | ${kB(row.bytes)} | ${row.chunks} |`);
}
