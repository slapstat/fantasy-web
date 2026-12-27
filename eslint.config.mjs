// @ts-check
import tseslint from 'typescript-eslint';
import angular from 'angular-eslint';
import sonarjs from 'eslint-plugin-sonarjs';
import reactHooks from 'eslint-plugin-react-hooks';
import { DESIGN_LEGACY } from './design-legacy.ts';

const DESIGN = 'See DESIGN.md and .claude/rules/design-system.md.';

/** The elements the design system draws, and what draws each. */
const OWN_ELEMENTS = {
  button: 'Button, ToggleGroup or a trigger',
  input: 'Input, InputGroup, Checkbox, RadioGroup or Slider',
  select: 'NativeSelect or Select',
  textarea: 'Textarea',
  table: 'Table',
  dialog: 'Dialog, AlertDialog or Sheet',
  details: 'Accordion or Collapsible',
  fieldset: 'FieldSet',
  label: 'FieldLabel',
  hr: 'Separator',
  progress: 'Progress',
};

/** A colour by value or from Tailwind's own palette, where the theme has a role for it. */
const OWN_COLOR =
  '(^|[\\s:])-?(bg|text|border(-[trblxyse])?|ring|ring-offset|outline|fill|stroke|from|via|to|shadow|accent|caret|divide|decoration|placeholder)-' +
  '((white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(-[0-9]+)?([\\s/]|$)|\\[(#|rgb|hsl|okl|var|color-mix)|\\(--)' +
  // ... or as a property of its own: [color:#fff]
  '|\\[([a-z]+-)?(color|background|fill|stroke):';

export default tseslint.config(
  {
    // Generated from specs/bff-openapi.yaml, and React Router's generated route types.
    ignores: ['src/app/api/**', 'app/api/**', '.react-router/**'],
  },
  {
    files: ['src/**/*.ts'],
    extends: [...tseslint.configs.recommendedTypeChecked, ...angular.configs.tsRecommended],
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
    processor: angular.processInlineTemplates,
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // require-await is a stylistic rule, not a defect detector, and false-positives
      // on Promise-contract callbacks (e.g. @angular/forms/signals submit actions).
      '@typescript-eslint/require-await': 'off',
      // no-unsafe-enum-comparison false-positives on the idiomatic comparison of
      // HttpErrorResponse.status (number) against the HttpStatusCode enum, which is safe.
      '@typescript-eslint/no-unsafe-enum-comparison': 'off',
    },
  },
  {
    // React (docs/REACT-MIGRATION.md) and the Node scripts that build and serve it: the same
    // type-aware rules, with React's hook rules in place of Angular's.
    files: ['app/**/*.{ts,tsx}', 'scripts/**/*.ts'],
    extends: [
      ...tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat['recommended-latest'],
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // As for Angular's code above.
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    ...sonarjs.configs.recommended,
    files: ['src/**/*.ts', 'app/**/*.{ts,tsx}', 'scripts/**/*.ts'],
    rules: {
      ...sonarjs.configs.recommended.rules,
      // Test-assertion style nit that fires across every spec — not a simplification.
      'sonarjs/prefer-specific-assertions': 'off',
      // FP: environment.prod.ts holds an http placeholder the Docker build replaces with
      // the real https URL at build time.
      'sonarjs/no-clear-text-protocols': 'off',
      // FP: an Angular CanActivateFn legitimately returns boolean | UrlTree.
      'sonarjs/function-return-type': 'off',
      // Subjective complexity threshold; refactoring is beyond a simplification scan.
      'sonarjs/cognitive-complexity': 'off',
    },
  },
  {
    // The design system is the only place a control, a surface or a colour is drawn.
    files: ['app/**/*.tsx'],
    ignores: ['app/components/ui/**', 'app/**/*.spec.tsx', 'app/testing/**', ...DESIGN_LEGACY],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...Object.entries(OWN_ELEMENTS).map(([element, component]) => ({
          selector: `JSXOpeningElement[name.name='${element}']`,
          message: `<${element}> is drawn by the design system: use ${component} from ~/components/ui. ${DESIGN}`,
        })),
        {
          selector: "JSXAttribute[name.name='style']",
          message: `Say it with a class. Only a value measured at run time has no class: disable the rule on that line and say what is measured. ${DESIGN}`,
        },
        ...['Literal[value=', 'TemplateElement[value.raw='].map((node) => ({
          selector: `${node}/${OWN_COLOR}/]`,
          message: `A colour is named by its role (bg-primary, text-muted-foreground), never by its value. ${DESIGN}`,
        })),
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'class-variance-authority',
              message: `Only app/components/ui builds on this. ${DESIGN}`,
            },
          ],
          patterns: [
            { group: ['@base-ui/*'], message: `Only app/components/ui builds on this. ${DESIGN}` },
            {
              // The theme is what a page built on the design system imports, until every page is.
              group: ['*.css', '!**/app/styles.css', '!../../styles.css'],
              message: `A page brings no stylesheet of its own. ${DESIGN}`,
            },
          ],
        },
      ],
    },
  },
  {
    // shadcn's own code, kept as close to its source as the theme allows, so that
    // `shadcn add --diff` stays readable: how it types its props is its own.
    files: ['app/components/ui/**/*.tsx'],
    rules: { 'sonarjs/prefer-read-only-props': 'off' },
  },
  {
    files: ['**/*.spec.ts', '**/*.spec.tsx'],
    rules: {
      // Angular's TestBed types fixture.nativeElement / inject() mocks as `any`,
      // so the type-unsafe-flow rules fire on idiomatic test code. Explicit `any`
      // stays banned via no-explicit-any (inherited).
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
  {
    files: ['**/*.html'],
    extends: [...angular.configs.templateRecommended],
    rules: {},
  },
);
