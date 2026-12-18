#!/usr/bin/env node
/**
 * Holds the app's copy to the settled part of its writing standard: COPY-RULES.md.
 *
 * The rules that need a machine are not the ones banning a word. Those hold by themselves,
 * because "supercharge" is conspicuous the moment you type it: the whole marketing-vocabulary
 * list came to two hits across 68 templates. The ones that need a machine are the pick-one-name
 * rules, where both options read fine: nothing feels wrong while writing the wrong one, so nothing
 * sends anyone to look the rule up, and no reviewer diffs vocabulary across 68 files. A script
 * settles it in a millisecond.
 *
 * Scope is deliberately narrow: templates only, visible text plus the attributes that carry copy.
 * A `.ts` string literal sits next to identifiers, css classes and urls that trip every word
 * rule, and a check that cries wolf gets skipped rather than fixed. React's templates are the JSX
 * of its `.tsx` files (docs/REACT-MIGRATION.md): their text and copy attributes are read with
 * TypeScript's own parser and checked as a template would be, and nothing else in the file.
 *
 * Ratcheted against .github/copy-baseline.json, so it blocks new violations without demanding
 * the back catalogue be fixed first. `--update` rewrites the baseline.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';

const ROOT = process.cwd();
const RULES = join(ROOT, 'COPY-RULES.md');
const BASELINE = join(ROOT, '.github', 'copy-baseline.json');
const SCAN = join(ROOT, 'src', 'app');
// React's app (docs/REACT-MIGRATION.md), absent from a checkout that predates it.
const REACT = join(ROOT, 'app');
const update = process.argv.includes('--update');

/** The rows of the markdown table under a `## heading`, minus its header and divider row. */
function table(markdown, heading) {
  const section = markdown.split(/^## /m).find((s) => s.startsWith(heading));
  if (!section) throw new Error(`COPY-RULES.md has no "## ${heading}" section`);
  return section
    .split('\n')
    .filter((line) => line.trim().startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim()),
    );
}

const markdown = readFileSync(RULES, 'utf8');

/** Every phrase the check looks for, what to write instead, and why. */
const rules = [
  ...table(markdown, 'Terminology').flatMap(([concept, use, never]) =>
    never
      .split(',')
      .map((term) => term.trim())
      .filter(Boolean)
      .map((term) => ({ term, instead: use, why: concept.toLowerCase() })),
  ),
  ...table(markdown, 'Phrases to avoid').map(([term, instead]) => ({
    term,
    instead,
    why: 'on the avoid list',
  })),
  // Casing IS the rule in this table, so these alone match case-sensitively. A case-insensitive
  // "Slapstat" rule matches the correct "SlapStat" and reports all 40 of them as violations.
  ...table(markdown, 'Spelling and casing').map(([term, instead]) => ({
    term,
    instead,
    why: 'spelled or cased wrong',
    exact: true,
  })),
  // A cell names its mark and gives the character in parentheses: "em dash (—)". The character is
  // what gets matched, and anywhere, not as a whole word: "season—every" has letters on both sides
  // and a word-boundary match would never see it.
  ...table(markdown, 'Punctuation').map(([cell, instead]) => ({
    term: cell.match(/\(([^)]+)\)/)?.[1] ?? cell,
    label: cell,
    instead,
    why: 'punctuation',
    anywhere: true,
  })),
];

function templates(dir, extension = '.html') {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return templates(path, extension);
    return path.endsWith(extension) && !path.endsWith(`.spec${extension}`) ? [path] : [];
  });
}

// The JSX attributes that carry copy, as `copyIn` reads them from a template.
const COPY_ATTRIBUTES = new Set(['aria-label', 'placeholder', 'title', 'alt', 'label']);

const escapeAttribute = (text) => text.replace(/"/g, '&quot;');

/**
 * A `.tsx` file's copy as a template that holds only it, so every rule below reads JSX as it reads
 * Angular's HTML: each run of an element's text as a paragraph (an expression in it counts as one
 * word, as `{{ }}` does), and each copy attribute with a plain string on an empty element.
 */
function jsxAsTemplate(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const parts = [];
  const textOf = (children) => {
    let block = '';
    const flush = () => {
      if (block.trim()) parts.push(`<p>${block}</p>`);
      block = '';
    };
    for (const child of children) {
      if (ts.isJsxText(child)) block += child.text;
      else if (ts.isJsxExpression(child)) {
        const literal = child.expression && ts.isStringLiteralLike(child.expression);
        // A comment is an empty expression, and reads as nothing.
        if (child.expression) block += literal ? child.expression.text : 'value';
      } else flush();
    }
    flush();
  };
  const visit = (node) => {
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) textOf(node.children);
    if (ts.isJsxAttribute(node) && COPY_ATTRIBUTES.has(node.name.getText(file))) {
      const value = node.initializer;
      const text = value && ts.isStringLiteral(value) ? value.text
        : value && ts.isJsxExpression(value) && value.expression && ts.isStringLiteralLike(value.expression)
          ? value.expression.text
          : null;
      if (text !== null) parts.push(`<x ${node.name.getText(file)}="${escapeAttribute(text)}"></x>`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return parts.join('\n');
}

/** A template's markup: an Angular `.html` file as it is, a React `.tsx` file's JSX copy. */
const templateOf = (path) => {
  const source = readFileSync(path, 'utf8');
  return path.endsWith('.tsx') ? jsxAsTemplate(path, source) : source;
};

/** What a reader actually sees: the text between the tags, plus the attributes carrying copy. */
function copyIn(html) {
  const visible = html
    .replace(/<svg\b[\s\S]*?<\/svg>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ');
  // `label` covers <optgroup>/<option> and the components' own label inputs; "My projections"
  // shipped in an <optgroup label> while the rule banning it was already in force.
  const attrs = [
    ...html.matchAll(/(?<![\w-])(?:appTooltip|aria-label|placeholder|title|alt|label)="([^"]*)"/g),
  ]
    .map((match) => match[1])
    .join(' ');
  // The entity renders as the character, so it is the character as far as a reader is concerned.
  return `${visible} ${attrs}`.replace(/&mdash;/g, '—');
}

/** Every tooltip a template sets: the static attribute, and each string literal in a bound one. */
function tooltipsIn(html) {
  return [
    ...[...html.matchAll(/(?<![\w-])appTooltip="([^"]*)"/g)].map((match) => match[1]),
    ...[...html.matchAll(/\[appTooltip\]="([^"]*)"/g)].flatMap((match) =>
      [...match[1].matchAll(/'([^']*)'/g)].map((literal) => literal[1]),
    ),
  ];
}

/** Each run of visible text between two tags or control-flow braces, as a reader sees it. */
function textBlocksIn(html) {
  return (
    html
      .replace(/<svg\b[\s\S]*?<\/svg>/g, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      // An interpolation renders as some value; count it as one word rather than its source.
      .replace(/\{\{[\s\S]*?\}\}/g, 'value')
      .replace(/&#?\w+;/g, 'x')
      .replace(
        /@(?:if|else if|else|for|switch|case|default|empty|defer|placeholder|loading)\b[^{]*\{/g,
        '<',
      )
      .replace(/\}/g, '<')
      .split(/<[^>]*>|</)
  );
}

// Legal text is written to be complete, not short; the length caps would only split its sentences.
const LEGAL = ['src/app/privacy/', 'src/app/terms/', 'app/routes/privacy', 'app/routes/terms'];

const squash = (text) => text.replace(/\s+/g, ' ').trim();

// A cell reads "tooltip" or "text block" and its cap "60 characters".
const measured = { tooltip: tooltipsIn, 'text block': textBlocksIn };
for (const [where, most, instead] of table(markdown, 'Length')) {
  const max = Number(most.match(/\d+/)?.[0]);
  const strings = measured[where];
  if (!strings || !max)
    throw new Error(`COPY-RULES.md Length row "${where}" is not one the check knows`);
  rules.push({
    term: `${where} over ${max} characters`,
    instead,
    why: 'too long',
    count: (html) => strings(html).filter((s) => squash(s).length > max).length,
  });
}

// A build leaves `[[copy: what this text has to do]]` wherever a reader will see text, and the
// words are written afterwards in a pass of their own (COPY-RULES.md, *Placeholders*). Copy written
// as a side effect of building a component got no attention and was rewritten by hand, string by
// string, after it shipped. A placeholder is a promise of that pass, so none may merge: this is
// not ratcheted, and `--update` cannot baseline one. Templates and component code alike, since a
// string a component returns is read as much as one in a template.
const PLACEHOLDER = /\[\[copy:[^\]]*\]\]/g;
const GENERATED = ['src/app/api/', 'app/api/'];

function sources(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(html|tsx?)$/.test(path) && !/\.spec\.tsx?$/.test(path) ? [path] : [];
  });
}

const placeholders = [...sources(join(ROOT, 'src')), ...sources(REACT)].flatMap((path) => {
  const file = relative(ROOT, path).split(sep).join('/');
  if (GENERATED.some((dir) => file.startsWith(dir))) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .flatMap((line, i) => [...line.matchAll(PLACEHOLDER)].map((m) => `${file}:${i + 1}  ${m[0]}`));
});

if (placeholders.length) {
  console.error(
    `::error::${placeholders.length} copy placeholder(s) still waiting for their text:`,
  );
  for (const where of placeholders) console.error(`  ${where}`);
  console.error('Write them in one copy pass (the slapstat-copy skill), then run this again.');
  process.exit(1);
}

const ESCAPE = /[.*+?^${}()|[\]\\]/g;

const found = {};
for (const path of [...templates(SCAN), ...templates(REACT, '.tsx')]) {
  const file = relative(ROOT, path).split(sep).join('/');
  const html = templateOf(path);
  const haystack = copyIn(html);
  for (const { term, exact, anywhere, count: measure } of rules) {
    if (measure) {
      if (LEGAL.some((dir) => file.startsWith(dir))) continue;
      const count = measure(html);
      if (count) found[`${file} :: ${term}`] = count;
      continue;
    }
    const escaped = term.replace(ESCAPE, String.raw`\$&`);
    // Whole phrases only, so "starts" never fires inside "restarts". Punctuation is the exception.
    const source = anywhere ? escaped : String.raw`(?<![\w-])` + escaped + String.raw`(?![\w-])`;
    const pattern = new RegExp(source, exact || anywhere ? 'g' : 'gi');
    const count = (haystack.match(pattern) ?? []).length;
    if (count) found[`${file} :: ${term}`] = count;
  }
}

if (update) {
  writeFileSync(BASELINE, `${JSON.stringify(found, Object.keys(found).sort(), 2)}\n`);
  console.log(`Baseline rewritten: ${Object.keys(found).length} entries.`);
  process.exit(0);
}

let baseline;
try {
  baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
} catch {
  console.error(`::error::${BASELINE} is missing. Create it with: npm run check:copy -- --update`);
  process.exit(1);
}

const added = Object.entries(found).filter(([key, n]) => n > (baseline[key] ?? 0));
const fixed = Object.entries(baseline).filter(([key, n]) => (found[key] ?? 0) < n);

if (added.length) {
  console.error(`::error::${added.length} new copy-rule violation(s):`);
  for (const [key, n] of added) {
    const [file, term] = key.split(' :: ');
    const rule = rules.find((r) => r.term === term);
    const allowed = baseline[key] ?? 0;
    console.error(`  ${file}`);
    console.error(
      `    "${rule.label ?? term}" x${n}${allowed ? ` (baseline allows ${allowed})` : ''}` +
        ` - ${rule.why}: write "${rule.instead}"`,
    );
  }
  console.error('Rules: COPY-RULES.md. Judgement rather than rules: the slapstat-copy skill.');
  process.exit(1);
}

if (fixed.length) {
  console.log(`${fixed.length} baselined violation(s) are gone. Tighten it:`);
  console.log('  npm run check:copy -- --update   (commit the smaller baseline in the same PR)');
}
console.log(`Copy rules: ${rules.length} checked across the templates, no new violations.`);
