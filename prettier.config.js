// @ts-check
import { DESIGN_LEGACY } from './design-legacy.ts';

/** @type {import('prettier').Config} */
export default {
  printWidth: 100,
  singleQuote: true,
  overrides: [
    { files: '*.html', options: { parser: 'angular' } },
    {
      // Tailwind's classes in Tailwind's order. The files not yet moved keep class names of their own.
      files: ['app/**/*.tsx'],
      excludeFiles: [...DESIGN_LEGACY, 'app/**/*.spec.tsx'],
      options: {
        plugins: ['prettier-plugin-tailwindcss'],
        tailwindStylesheet: './app/styles.css',
        tailwindFunctions: ['cn', 'buttonVariants'],
      },
    },
  ],
};
