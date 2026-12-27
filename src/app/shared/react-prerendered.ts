/**
 * The React pages rendered into their own `<path>/index.html` when the app is built, signed out,
 * so a crawler or a reader that runs no scripts gets the text, as Angular prerendered them
 * (`app.routes.server.ts` did until they moved). `react-router.config.ts` builds them; the crawl
 * and link-preview specs read the same list. Free of any framework and of React Router's types,
 * which would bring Node's into Angular's compilation.
 */
export const REACT_PRERENDERED: readonly string[] = [
  '/',
  '/privacy',
  '/terms',
  '/register',
  '/premium',
];
