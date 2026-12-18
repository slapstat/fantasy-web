import type { Middleware } from 'openapi-fetch';

/**
 * The `Accept` header Angular's generated client sends, which openapi-fetch leaves out: each
 * operation asks for the media type its successful answer carries (ng-openapi-gen writes it into
 * every function of `src/app/api/fn/`). Every operation answers JSON but these, keyed by method
 * and the spec's path; `accept.spec.ts` holds the table to Angular's client, operation by
 * operation, so a new endpoint that answers something else fails there first.
 */
const NOT_JSON: Readonly<Record<string, string>> = {
  'GET /api/v1/account/avatar': 'image/*',
  'PUT /api/v1/account/avatar': '*/*',
  'DELETE /api/v1/account/avatar': '*/*',
  'POST /api/v1/account/sessions/revoke': '*/*',
  'DELETE /api/v1/admin/premium/grants/{userId}': '*/*',
  'POST /api/v1/auth/logout': '*/*',
  'POST /api/v1/auth/password/forgot': '*/*',
  'POST /api/v1/auth/password/reset': '*/*',
  'POST /api/v1/auth/verify': '*/*',
  'POST /api/v1/auth/verify/resend': '*/*',
  'PUT /api/v1/espn/credentials': '*/*',
  'DELETE /api/v1/espn/credentials': '*/*',
  'POST /api/v1/feedback': '*/*',
  'GET /api/v1/players/{playerId}/headshot': 'image/png',
  'DELETE /api/v1/projections/{id}': '*/*',
  'GET /api/v1/shared/{token}/avatar': 'image/*',
};

/** What Angular's client asks for from this operation: any media type, for an answer without a body. */
export function acceptFor(method: string, schemaPath: string): string {
  return NOT_JSON[`${method.toUpperCase()} ${schemaPath}`] ?? 'application/json';
}

/** Puts Angular's `Accept` on each call that does not set one of its own. */
export const acceptLikeAngular: Middleware = {
  onRequest({ request, schemaPath }) {
    if (request.headers.has('Accept')) {
      return undefined;
    }
    request.headers.set('Accept', acceptFor(request.method, schemaPath));
    return request;
  },
};
