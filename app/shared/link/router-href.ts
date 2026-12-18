/**
 * The address Angular's `routerLink` writes into a link's `href` for a path with `queryParams` and
 * a `fragment`, character for character, so a link means the same in either app: a query value
 * that is null or undefined is left out, and the rest are encoded as Angular's URL serializer
 * encodes them (`encodeURIComponent`, with `@ : $ , ;` left as they are), the fragment as
 * `encodeURI` would.
 */
export function routerHref(
  path: string,
  options: {
    readonly query?: Readonly<Record<string, string | number | boolean | null | undefined>>;
    readonly fragment?: string;
  } = {},
): string {
  const query = Object.entries(options.query ?? {})
    .filter((entry): entry is [string, string | number | boolean] => entry[1] != null)
    .map(([key, value]) => `${encodeQuery(key)}=${encodeQuery(String(value))}`)
    .join('&');
  const search = query ? '?' + query : '';
  const fragment = options.fragment === undefined ? '' : '#' + encodeURI(options.fragment);
  return path + search + fragment;
}

/** Angular's `encodeUriQuery`. */
function encodeQuery(value: string): string {
  return encodeURIComponent(value)
    .replaceAll('%40', '@')
    .replaceAll(/%3A/gi, ':')
    .replaceAll('%24', '$')
    .replaceAll(/%2C/gi, ',')
    .replaceAll(/%3B/gi, ';');
}
