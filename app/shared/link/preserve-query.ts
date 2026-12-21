import { routerQuery } from './router-href';

/**
 * A link to `path` that keeps the page's query, Angular's `queryParamsHandling="preserve"`: the
 * query as Angular's router reads it and writes it again (`routerQuery`), so `a+b` and `a%20b` both
 * come out `a%20b`, and a repeated key keeps every value, gathered at its first place. No fragment:
 * `preserve` keeps the query alone.
 *
 * @param search the page's query, `?…` or empty, as `useLocation().search` gives it
 */
export function withQueryOf(path: string, search: string): string {
  const { query } = routerQuery(search);
  return query ? `${path}?${query}` : path;
}
