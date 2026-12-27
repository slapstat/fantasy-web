/**
 * Holds the app to its design system (DESIGN.md): a page is built from `app/components/ui`, and
 * brings no stylesheet of its own. ESLint reads the markup; this reads what ESLint cannot see:
 *
 * - a stylesheet of a page's own: a CSS module next to a file that has moved, one nobody imports,
 *   or a plain stylesheet beside the theme,
 * - a name on the list of files not yet moved (`design-legacy.ts`) that has moved or is gone, so
 *   what has moved stays moved,
 * - a page built on the design system whose folder is not under `@source` in the theme: Tailwind
 *   writes no classes for it, and it ships without its layout,
 * - a component in `app/components/ui` that nothing uses, which is weight and one more thing to
 *   keep in the theme. `shadcn add` brings it back the day a page needs it.
 *
 *   node scripts/check-design.ts
 */
import { readFileSync, readdirSync } from 'node:fs';
import { DESIGN_LEGACY } from '../design-legacy.ts';

const OWN_MARKUP =
  /<(button|input|select|textarea|table|dialog|details|fieldset|label|hr|progress)\b|\.module\.css|\bstyle=\{/;

/** The theme. The pages not yet moved also stand on `src/styles.css`, which Angular shares. */
const STYLESHEETS = ['app/styles.css'];

export interface Source {
  /** From the repo's root, with forward slashes. */
  path: string;
  text: string;
}

export function problems(sources: readonly Source[], legacy: readonly string[]): string[] {
  const found: string[] = [];
  const byPath = new Map(sources.map((source) => [source.path, source.text]));
  for (const path of legacy) {
    const text = byPath.get(path);
    if (text === undefined) {
      found.push(`${path} is gone: take it off design-legacy.ts`);
    } else if (!OWN_MARKUP.test(text)) {
      found.push(`${path} has moved to the design system: take it off design-legacy.ts`);
    }
  }

  const code = sources.filter(({ path }) => /\.tsx?$/.test(path) && !/\.spec\.tsx?$/.test(path));
  for (const { path } of sources) {
    if (path.endsWith('.css') && !path.endsWith('.module.css') && !STYLESHEETS.includes(path)) {
      found.push(`${path} is a stylesheet of its own: the theme is app/styles.css`);
    }
    if (path.endsWith('.module.css')) {
      const name = path.slice(path.lastIndexOf('/') + 1);
      const users = code.filter(({ text }) => text.includes(`/${name}'`));
      if (users.length === 0) {
        found.push(`${path} is imported nowhere: delete it`);
      }
      for (const user of users.filter((source) => !legacy.includes(source.path))) {
        found.push(`${user.path} imports ${name}: style it with the design system instead`);
      }
    }
    const component = /^app\/components\/ui\/([a-z-]+)\.tsx$/.exec(path)?.[1];
    if (
      component &&
      !code.some(
        ({ text }) =>
          text.includes(`components/ui/${component}'`) ||
          text.includes(`components/ui/${component}"`),
      )
    ) {
      found.push(`${path} is used nowhere: delete it, shadcn add brings it back`);
    }
  }
  const theme = byPath.get(STYLESHEETS[0]) ?? '';
  const folders = [...theme.matchAll(/@source '\.\/([^']+)'/g)].map((match) => `app/${match[1]}/`);
  for (const { path, text } of code) {
    if (text.includes('components/ui/') && !folders.some((folder) => path.startsWith(folder))) {
      found.push(`${path} is under no @source in app/styles.css, so its classes are not made`);
    }
  }
  return found;
}

if (import.meta.main) {
  const sources = readdirSync('app', { recursive: true, encoding: 'utf8' })
    .map((file) => `app/${file.replaceAll('\\', '/')}`)
    .filter((path) => /\.(tsx?|css)$/.test(path))
    .map((path) => ({ path, text: readFileSync(path, 'utf8') }));
  const found = problems(sources, DESIGN_LEGACY);
  for (const problem of found) {
    console.error(problem);
  }
  if (found.length > 0) {
    process.exitCode = 1;
  } else {
    console.log(`Design system: ${DESIGN_LEGACY.length} file(s) still to move.`);
  }
}
