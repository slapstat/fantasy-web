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

/**
 * The address Angular's router gives a guard as `state.url` for a URL the browser asked for: each
 * part decoded and written again by Angular's URL serializer, so `a%20b` and `a+b` in the query
 * both come out `a%20b`, a repeated query key stays repeated, and a trailing slash is dropped as
 * Angular's `Location` drops it. `fragment` is the `#…` part, or empty for none.
 */
export function routerUrl(url: URL, fragment: string): string {
  let path = url.pathname;
  while (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  path = path
    .split('/')
    .map((segment) => encodeSegment(decodeOrKeep(segment)))
    .join('/');
  // Gathered into an object as Angular's parser gathers them, so the keys come out in its order:
  // a repeated key's values together, at its first place, and keys that read as integers first.
  const params: Record<string, string[]> = {};
  for (const [key, value] of url.searchParams) {
    params[key] ??= [];
    params[key].push(value);
  }
  const query = Object.entries(params)
    .flatMap(([key, values]) => values.map((value) => `${encodeQuery(key)}=${encodeQuery(value)}`))
    .join('&');
  const hash = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  return path + (query ? '?' + query : '') + (fragment ? '#' + encodeURI(decodeOrKeep(hash)) : '');
}

/**
 * The path Angular's `routerLink` writes into a link's `href` for a path given to it as a string:
 * split on `/`, with empty segments and `..` left out (and a leading `.`), each segment encoded as
 * Angular's URL serializer encodes one. So `//host` comes out `/host`, a trailing slash goes, and
 * `%` comes out `%25`. For an absolute path, which is all this app hands a link.
 */
export function routerLinkPath(path: string): string {
  const segments = path
    .split('/')
    .filter(
      (segment, index) => segment !== '' && segment !== '..' && !(index === 0 && segment === '.'),
    );
  return '/' + segments.map(encodeSegment).join('/');
}

function decodeOrKeep(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Angular's `encodeUriString`, which its query and its path segments start from. */
function encodeUriString(value: string): string {
  return encodeURIComponent(value)
    .replaceAll('%40', '@')
    .replaceAll(/%3A/gi, ':')
    .replaceAll('%24', '$')
    .replaceAll(/%2C/gi, ',');
}

/** Angular's `encodeUriQuery`. */
function encodeQuery(value: string): string {
  return encodeUriString(value).replaceAll(/%3B/gi, ';');
}

/** Angular's `encodeUriSegment`. */
function encodeSegment(value: string): string {
  return encodeUriString(value)
    .replaceAll('(', '%28')
    .replaceAll(')', '%29')
    .replaceAll(/%26/gi, '&');
}
