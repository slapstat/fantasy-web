import { routerHref } from './router-href';

/**
 * A link to `path` that keeps the page's query, Angular's `queryParamsHandling="preserve"`: the
 * query as Angular's router reads it and writes it again, so `a+b` and `a%20b` both come out
 * `a%20b`, and a repeated key keeps every value, gathered at its first place as Angular's
 * parser gathers them into one object. No fragment: `preserve` keeps the query alone.
 *
 * @param search the page's query, `?…` or empty, as `useLocation().search` gives it
 */
export function withQueryOf(path: string, search: string): string {
  const params: Record<string, string[]> = {};
  for (const [key, value] of new URLSearchParams(search)) {
    params[key] = [...(params[key] ?? []), value];
  }
  const query = Object.entries(params)
    .flatMap(([key, values]) =>
      values.map((value) => routerHref('', { query: { [key]: value } }).slice(1)),
    )
    .join('&');
  return query ? `${path}?${query}` : path;
}
