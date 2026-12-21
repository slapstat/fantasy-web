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
 * Angular's `Location` drops it. `fragment` is the `#…` part, or empty for none; it is left out
 * where Angular stops reading the query before its end, as Angular's parser leaves it out.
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
  const { query, complete } = routerQuery(url.search);
  const hash = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  const tail = fragment && complete ? '#' + encodeURI(decodeOrKeep(hash)) : '';
  return path + (query ? '?' + query : '') + tail;
}

/**
 * A query, `?…` or empty, as Angular's router reads it (`DefaultUrlSerializer.parse`) and writes it
 * again, without the `?`. A key runs to the first `=`, `?`, `&` or `#`, a value to the first `&` or
 * `#`, and a `+` in either is a space. A repeated key's values are gathered at its first place, and
 * keys that read as integers come first, as in the object Angular gathers them into. Reading stops
 * at a part with no key (`=x`) or a key ended by a `?`: Angular drops the rest of the query and the
 * fragment, and `complete` is false. A key named `__proto__` is dropped, as Angular's object takes
 * it through the prototype setter, which ignores a string. A malformed escape is kept as written,
 * where Angular's router gives up on the whole URL.
 */
export function routerQuery(search: string): {
  readonly query: string;
  readonly complete: boolean;
} {
  // A null-prototype object rather than a Map: its keys come out in the order of the plain object
  // Angular's parser fills, integer-like keys first, with nothing to sort by hand, and with no
  // prototype a key such as `constructor` or `toString` finds nothing inherited under its name.
  const params = Object.create(null) as Record<string, string[]>;
  let rest = readQueryParam(search.startsWith('?') ? search.slice(1) : search, params);
  while (rest.startsWith('&')) {
    rest = readQueryParam(rest.slice(1), params);
  }
  const query = Object.entries(params)
    .flatMap(([key, values]) => values.map((value) => `${encodeQuery(key)}=${encodeQuery(value)}`))
    .join('&');
  return { query, complete: rest === '' };
}

/** Angular's `parseQueryParam`: reads one `key=value` from the start of `rest`, and returns the rest. */
function readQueryParam(rest: string, params: Record<string, string[]>): string {
  const key = /^[^=?&#]+/.exec(rest)?.[0];
  if (!key) {
    return rest;
  }
  let value = '';
  let after = rest.slice(key.length);
  if (after.startsWith('=')) {
    value = /^[^&#]+/.exec(after.slice(1))?.[0] ?? '';
    after = after.slice(1 + value.length);
  }
  const name = decodeQuery(key);
  if (name === '__proto__') {
    return after;
  }
  if (Object.hasOwn(params, name)) {
    params[name].push(decodeQuery(value));
  } else {
    params[name] = [decodeQuery(value)];
  }
  return after;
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

/** Angular's `decodeQuery`, a `+` read as a space, keeping a malformed escape as written. */
function decodeQuery(value: string): string {
  try {
    return decodeURIComponent(value.replaceAll('+', '%20'));
  } catch {
    return value.replaceAll('+', ' ');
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
