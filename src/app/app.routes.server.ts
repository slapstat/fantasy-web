import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Angular prerenders nothing any more: every public page is React's, and is prerendered there
 * (react-prerendered.ts, whose comment says why; crawl-rules.spec.ts checks that every indexable
 * page is). Its shell, index.csr.html, is built for the day a route is given back to it.
 */
export const serverRoutes: ServerRoute[] = [{ path: '**', renderMode: RenderMode.Client }];
