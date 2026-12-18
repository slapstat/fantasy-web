import createClient from 'openapi-fetch';
import { describe, expect, it } from 'vitest';
import type { paths } from '../api/schema';
import { acceptFor, acceptLikeAngular } from './accept';

/**
 * Angular's generated client, one function per operation (`npm run generate:api` writes both
 * clients). Each names its path, its method and the `Accept` it sends.
 */
const angularClient = import.meta.glob<string>('../../src/app/api/fn/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

interface Operation {
  readonly method: string;
  readonly path: string;
  readonly accept: string;
}

function operationOf(file: string, source: string): Operation {
  const method = /new RequestBuilder\(rootUrl, [\w$]+\.PATH, '(\w+)'\)/.exec(source)?.[1];
  const path = /\.PATH = '([^']+)'/.exec(source)?.[1];
  const accept = /accept: '([^']+)'/.exec(source)?.[1];
  if (!method || !path || !accept) {
    throw new Error(`${file} does not read as a generated operation`);
  }
  return { method: method.toUpperCase(), path, accept };
}

const operations = Object.entries(angularClient).map(([file, source]) => operationOf(file, source));

/** A client like the app's, whose network only records what it was sent. */
function recordingClient() {
  const sent: Request[] = [];
  const api = createClient<paths>({
    baseUrl: 'http://bff.test',
    fetch: (request: Request) => {
      sent.push(request);
      return Promise.resolve(new Response(null, { status: 204 }));
    },
  });
  api.use(acceptLikeAngular);
  return { api, sent };
}

describe('the Accept header', () => {
  it("reads every operation of Angular's client", () => {
    expect(operations.length).toBeGreaterThan(80);
  });

  it.each(operations)('asks $method $path for $accept, as Angular does', (operation) => {
    expect(acceptFor(operation.method, operation.path)).toBe(operation.accept);
  });

  it('asks for JSON from an operation that answers JSON', async () => {
    const { api, sent } = recordingClient();

    await api.GET('/api/v1/features');

    expect(sent[0]?.headers.get('Accept')).toBe('application/json');
  });

  it('asks for anything from an operation that answers no body', async () => {
    const { api, sent } = recordingClient();

    await api.POST('/api/v1/auth/password/forgot', { body: { email: 'someone@example.test' } });

    expect(sent[0]?.headers.get('Accept')).toBe('*/*');
    expect(sent[0]?.headers.get('Content-Type')).toBe('application/json');
  });

  it('keeps an Accept the call sets itself', async () => {
    const { api, sent } = recordingClient();

    await api.GET('/api/v1/account/avatar', { parseAs: 'blob', headers: { Accept: 'image/webp' } });

    expect(sent[0]?.headers.get('Accept')).toBe('image/webp');
  });
});
