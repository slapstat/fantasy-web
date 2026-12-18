/**
 * What a feedback report may say about where it was sent from, free of any framework: Angular's
 * feedback form and both apps' footers (whose Send Feedback link carries the page) read it.
 */

/** The caps the BFF enforces on a feedback request, mirrored so the form can say so first. */
export const FEEDBACK_TITLE_MAX_LENGTH = 120;
export const FEEDBACK_DESCRIPTION_MAX_LENGTH = 5000;
const FEEDBACK_PAGE_MAX_LENGTH = 200;
const FEEDBACK_PAGE_PATTERN = /^\/[A-Za-z0-9/_.~%-]*$/;

/**
 * The path a report is about, from a URL the app was on. Only the path: a query string or a
 * fragment can carry a single-use token, and the BFF refuses anything else rather than file it.
 */
export function feedbackPage(url: string | null | undefined): string | undefined {
  const path = url?.split(/[?#]/)[0];
  if (!path || path.length > FEEDBACK_PAGE_MAX_LENGTH || !FEEDBACK_PAGE_PATTERN.test(path)) {
    return undefined;
  }
  return path;
}
