import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { personaOf, subOfToken } from './personas.ts';
import { match, type MockRequest, type MockResponse } from './routes.ts';
import { reset, stateOf } from './state.ts';

/**
 * A stand-in for the BFF, for the parity and characterization runs (docs/REACT-MIGRATION.md):
 * every page of the web gets an answer, the same one on every run, from synthetic fixtures typed
 * against the generated API models (`npm run e2e:typecheck` compiles them), with no account,
 * service or network behind it.
 *
 * Run by Node directly (type stripping, Node 22.18 or later):
 *
 *   node e2e/mock-bff/server.ts            # http://localhost:8080, the dev environment's apiUrl
 *   MOCK_BFF_PORT=8381 node e2e/mock-bff/server.ts
 *
 * Also answers, outside the API:
 *   GET  /__mock/health                    200 once it listens (Playwright's webServer waits on it)
 *   GET  /__mock/requests?sub=<sub>        what was asked of it, for a flow that checks a write
 *   POST /__mock/reset[?sub=<sub>]         forgets what every account (or one) wrote
 *   POST /__mock/premium?sub=<sub>         makes an account Premium, as a paid checkout's webhook does
 */
const PORT = Number(process.env['MOCK_BFF_PORT'] ?? 8080);

/** Any page on this machine may call it, with credentials: the web's dev and preview origins. */
function allowedOrigin(origin: string | undefined): string | null {
  return origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ? origin : null;
}

interface LoggedRequest {
  at: number;
  method: string;
  path: string;
  query: string;
  sub: string | null;
  status: number;
  body: unknown;
}

const requestLog: LoggedRequest[] = [];
const LOG_LIMIT = 20_000;
const verbose = process.env['MOCK_BFF_LOG'] === '1';

function cookiesOf(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name) {
      cookies[name] = value.join('=');
    }
  }
  return cookies;
}

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) {
    return null;
  }
  if ((request.headers['content-type'] ?? '').includes('application/json')) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  // A multipart upload (the profile picture) is kept only as its size.
  return { bytes: text.length };
}

function send(response: ServerResponse, origin: string | null, result: MockResponse): void {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store', ...result.headers };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Vary'] = 'Origin';
  }
  if (result.body === undefined || result.status === 204) {
    response.writeHead(result.status, headers).end();
    return;
  }
  headers['Content-Type'] = 'application/json';
  response.writeHead(result.status, headers).end(JSON.stringify(result.body));
}

const server = createServer((request, response) => {
  void handle(request, response).catch((failure: unknown) => {
    console.error('mock-bff: handler failed', failure);
    send(response, allowedOrigin(request.headers.origin), {
      status: 500,
      body: { message: 'Mock failure' },
    });
  });
});

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const origin = allowedOrigin(request.headers.origin);
  const url = new URL(request.url ?? '/', 'http://mock.invalid');
  const method = request.method ?? 'GET';

  if (method === 'OPTIONS') {
    response
      .writeHead(204, {
        ...(origin
          ? {
              'Access-Control-Allow-Origin': origin,
              'Access-Control-Allow-Credentials': 'true',
              'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
              'Access-Control-Allow-Headers':
                request.headers['access-control-request-headers'] ?? 'Authorization, Content-Type',
              'Access-Control-Max-Age': '600',
            }
          : {}),
        Vary: 'Origin',
      })
      .end();
    return;
  }

  if (url.pathname.startsWith('/__mock/')) {
    handleControl(method, url, response, origin);
    return;
  }

  const bearer = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
  const sub = bearer ? subOfToken(bearer) : null;
  const who = sub ? personaOf(sub) : null;
  const body = await bodyOf(request);
  const found = match(method, url.pathname);
  let result: MockResponse;
  if (!found) {
    console.warn(`mock-bff: nothing answers ${method} ${url.pathname}${url.search}`);
    result = { status: 404, body: { message: `Not mocked: ${method} ${url.pathname}` } };
  } else if (bearer && !who) {
    // A token the mock did not mint is an expired session to the web, as the BFF would say.
    result = { status: 401, body: { message: 'Unauthorized' } };
  } else {
    const mockRequest: MockRequest = {
      method,
      path: url.pathname,
      query: url.searchParams,
      params: found.params,
      body,
      cookies: cookiesOf(request.headers.cookie),
      who,
    };
    result = found.handler(mockRequest);
  }
  requestLog.push({
    at: Date.now(),
    method,
    path: url.pathname,
    query: url.search,
    sub,
    status: result.status,
    body,
  });
  if (requestLog.length > LOG_LIMIT) {
    requestLog.splice(0, requestLog.length - LOG_LIMIT);
  }
  if (verbose) {
    console.log(`${result.status} ${method} ${url.pathname}${url.search} ${sub ?? '-'}`);
  }
  send(response, origin, result);
}

function handleControl(
  method: string,
  url: URL,
  response: ServerResponse,
  origin: string | null,
): void {
  const sub = url.searchParams.get('sub');
  if (method === 'GET' && url.pathname === '/__mock/health') {
    send(response, origin, { status: 200, body: { ok: true } });
  } else if (method === 'GET' && url.pathname === '/__mock/requests') {
    send(response, origin, {
      status: 200,
      body: sub ? requestLog.filter((entry) => entry.sub === sub) : requestLog,
    });
  } else if (method === 'POST' && url.pathname === '/__mock/reset') {
    reset(sub ?? undefined);
    const kept = sub ? requestLog.filter((entry) => entry.sub !== sub) : [];
    requestLog.splice(0, requestLog.length, ...kept);
    send(response, origin, { status: 204 });
  } else if (method === 'POST' && url.pathname === '/__mock/premium' && sub) {
    stateOf(sub).premiumGranted = true;
    send(response, origin, { status: 204 });
  } else {
    send(response, origin, { status: 404, body: { message: 'No such control' } });
  }
}

server.listen(PORT, () => {
  console.log(`mock-bff: listening on http://localhost:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
