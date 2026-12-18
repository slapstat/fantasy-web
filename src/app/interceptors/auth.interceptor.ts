import { inject } from '@angular/core';
import {
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpRequest,
  HttpStatusCode,
} from '@angular/common/http';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { isAuthEndpoint as isAuthUrl, isRefreshRefusal } from './request-policy';

/** The refresh endpoint's own refusal; see `isRefreshRefusal` in request-policy.ts. */
function refreshTokenRejected(error: unknown): boolean {
  return error instanceof HttpErrorResponse && isRefreshRefusal(error.status);
}

/**
 * The bearer token on an API call; credentials on an auth call (`isAuthEndpoint` in
 * request-policy.ts says why).
 */
function withSession(
  req: HttpRequest<unknown>,
  token: string | null,
  isAuthEndpoint: boolean,
): HttpRequest<unknown> {
  if (isAuthEndpoint) {
    return req.clone({ withCredentials: true });
  }
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const isAuthEndpoint = isAuthUrl(req.url);
  const token = authService.getToken();
  const authReq = withSession(req, token, isAuthEndpoint);

  return next(authReq).pipe(
    catchError((error: unknown) => {
      const isUnauthorized =
        error instanceof HttpErrorResponse && error.status === HttpStatusCode.Unauthorized;

      if (!isUnauthorized || isAuthEndpoint) {
        return throwError(() => error);
      }

      // A visitor who is not signed in has no session to end, and ending one navigates to
      // /login. Without this, a public page whose data happens to need auth ejected the
      // reader to the sign-in form instead of letting the page show its own error state.
      // The 401 still propagates — the caller decides what to say about it. Whether a refresh
      // cookie could have signed them in was already asked once, as the page loaded
      // (`AuthService.restoreSession`).
      if (!token) {
        return throwError(() => error);
      }

      return authService.refresh().pipe(
        // Scoped to the refresh alone, ahead of the retry: a 403 or a 5xx from the retried
        // request is that request's own answer and must not end a session that just refreshed.
        catchError((refreshError: unknown) => {
          if (refreshTokenRejected(refreshError)) {
            authService.endExpiredSession();
          }
          // Otherwise the tokens stay, the original call fails into its own error state with the
          // refresh's error (so "can't reach the server" rather than "sign in"), and the next
          // call tries to refresh again.
          return throwError(() => refreshError);
        }),
        switchMap((response) =>
          next(req.clone({ setHeaders: { Authorization: `Bearer ${response.token}` } })),
        ),
      );
    }),
  );
};
