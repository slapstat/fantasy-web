import { HttpInterceptorFn } from '@angular/common/http';
import { throwError, timeout } from 'rxjs';
import { RequestTimeoutError, timeoutMsFor } from './request-policy';

// The deadlines and why they are what they are live in request-policy.ts, which React's fetch
// layers read too; re-exported so this file stays the import site Angular's specs reach for.
export { READ_TIMEOUT_MS, timeoutMsFor, WRITE_TIMEOUT_MS } from './request-policy';

export const timeoutInterceptor: HttpInterceptorFn = (req, next) => {
  const timeoutMs = timeoutMsFor(req.method);
  return next(req).pipe(
    timeout({
      each: timeoutMs,
      with: () => throwError(() => new RequestTimeoutError(req.method, req.url, timeoutMs)),
    }),
  );
};
