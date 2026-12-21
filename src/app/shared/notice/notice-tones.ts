/** How loud a notice is, and which of the palette's token triples draws it. */
export type NoticeTone = 'info' | 'warning' | 'error';

/**
 * Whether the notice is a panel of its own (`boxed`) or a line in the flow of the page
 * (`inline`). The tone is the same either way; only the wash and the edge belong to the box.
 */
export type NoticeVariant = 'boxed' | 'inline';

/**
 * What each tone reaches for when a caller names no icon. Names both apps' icon sets carry, so
 * Angular's `<app-notice>` and React's `Notice` draw the same glyph from one table.
 */
export const TONE_ICONS = {
  info: 'info',
  warning: 'alert-triangle',
  error: 'alert-triangle',
} as const satisfies Record<NoticeTone, string>;
