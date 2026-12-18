interface ErrorBody {
  code?: unknown;
  message?: unknown;
}

/**
 * Yahoo's own sentence from a failed call's status and error body, free of any framework:
 * Angular's `yahoo-refused.ts` and React's `app/http/yahoo-refused.ts` read their errors through
 * it. The comment on `yahooRefusalMessage` there says why a refusal is told apart.
 *
 * @returns Yahoo's sentence, an empty string for a refusal that carried none, or null when the
 *   answer is not a Yahoo refusal at all.
 */
export function yahooRefusalOf(status: number, body: unknown): string | null {
  if (status !== 424) {
    return null;
  }
  const error = body as ErrorBody | null | undefined;
  if (error?.code !== 'YAHOO_ACCESS_DENIED') {
    return null;
  }
  return typeof error.message === 'string' ? error.message : '';
}
