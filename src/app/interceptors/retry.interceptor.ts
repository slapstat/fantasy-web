import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { retry, throwError, timer } from 'rxjs';
import { isTransientStatus, MAX_RETRIES, retryBackoffMs } from './request-policy';

// The rules live in request-policy.ts, which React's fetch layers read too; re-exported so this
// file stays the import site Angular's callers and specs reach for.
export {
  IDEMPOTENT_METHODS,
  MAX_RETRIES,
  retryBackoffMs,
  TRANSIENT_STATUSES,
} from './request-policy';

export function isTransientError(error: unknown, method: string): boolean {
  return error instanceof HttpErrorResponse && isTransientStatus(error.status, method);
}

export const retryInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(
    retry({
      count: MAX_RETRIES,
      delay: (error: unknown, retryCount) =>
        isTransientError(error, req.method)
          ? timer(retryBackoffMs(retryCount))
          : throwError(() => error),
    }),
  );
