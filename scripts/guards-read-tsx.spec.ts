// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GUARDS = join(REPO, '.github', 'scripts');

let checkout: string | undefined;

afterEach(() => {
  if (checkout) {
    rmSync(checkout, { recursive: true, force: true });
    checkout = undefined;
  }
});

/**
 * Runs a guard of `.github/scripts` (CI runs each in the repo's root) over a checkout holding only
 * the given files, beside an empty Angular app.
 */
function guard(script: string, files: Record<string, string>) {
  checkout = mkdtempSync(join(tmpdir(), 'guard-'));
  mkdirSync(join(checkout, 'src', 'app'), { recursive: true });
  writeFileSync(join(checkout, 'src', 'styles.css'), '');
  mkdirSync(join(checkout, '.github'));
  writeFileSync(join(checkout, '.github', 'copy-baseline.json'), '{}\n');
  copyFileSync(join(REPO, 'COPY-RULES.md'), join(checkout, 'COPY-RULES.md'));
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(checkout, file)), { recursive: true });
    writeFileSync(join(checkout, file), content);
  }
  const [command, ...args] = script.endsWith('.mjs')
    ? [process.execPath, join(GUARDS, script)]
    : ['bash', join(GUARDS, script)];
  const run = spawnSync(command, args, { cwd: checkout, encoding: 'utf8' });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

const PAGE = 'app/routes/draft.tsx';

/** A React page whose JSX holds `markup`. */
const page = (markup: string) =>
  `export default function Draft({ close }: { close: () => void }) {\n  return (\n    ${markup}\n  );\n}\n`;

describe("the guards read React's templates", () => {
  it.each([
    [
      'an icon drawn inline',
      'check-inline-icons.sh',
      '<svg viewBox="0 0 24 24"><path d="M0 0" /></svg>',
    ],
    ['a character standing in for an icon', 'check-inline-icons.sh', '<span>→ Next</span>'],
    ['a wait typed out as text', 'check-pending-states.sh', '<p>Loading players...</p>'],
    [
      'a native title tooltip',
      'check-native-tooltips.sh',
      '<span title="Back-to-backs">B2B</span>',
    ],
    [
      'a password field outside the sign-in pages',
      'check-password-fields.sh',
      '<input type="password" />',
    ],
    [
      'a backdrop that closes its dialog',
      'check-backdrop-clicks.sh',
      '<div className="dialog-backdrop" onClick={close} />',
    ],
    ['a misspelled name', 'check-copy.mjs', '<p>Welcome to Slapstat</p>'],
    ['a copy placeholder', 'check-copy.mjs', '<p>[[copy: what the empty board says]]</p>'],
  ])('%s, in a .tsx file (%s)', (_what, script, markup) => {
    const { status, output } = guard(script, { [PAGE]: page(markup) });

    expect(status, output).toBe(1);
    expect(output).toContain(PAGE);
  });

  it.each([
    [
      'an arrow in a JSX comment',
      'check-inline-icons.sh',
      '<p>\n      {/* → the next page */}\n      Next\n    </p>',
    ],
    [
      'a spread, which is no ellipsis',
      'check-pending-states.sh',
      '<Row {...{ close }} rows={[...[1, 2]]} />',
    ],
    [
      "a component's own title",
      'check-native-tooltips.sh',
      '<ErrorState title="Something went wrong" />',
    ],
    [
      'a backdrop that does not listen',
      'check-backdrop-clicks.sh',
      '<div className="dialog-backdrop" />',
    ],
    [
      'a name in code rather than copy',
      'check-copy.mjs',
      '<p data-brand={"Slapstat".length}>SlapStat</p>',
    ],
  ])('leave alone %s (%s)', (_what, script, markup) => {
    const { status, output } = guard(script, { [PAGE]: page(markup) });

    expect(status, output).toBe(0);
  });

  it('let the sign-in pages have their password field', () => {
    const { status, output } = guard('check-password-fields.sh', {
      'app/auth/sign-in.tsx': page('<input type="password" autoComplete="current-password" />'),
    });

    expect(status, output).toBe(0);
  });

  it("leave a spec's markup alone", () => {
    const { status, output } = guard('check-native-tooltips.sh', {
      'app/routes/draft.spec.tsx': page('<span title="x">x</span>'),
    });

    expect(status, output).toBe(0);
  });
});
