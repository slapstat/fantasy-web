import { type SubmitEvent, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  FEEDBACK_DESCRIPTION_MAX_LENGTH,
  FEEDBACK_TITLE_MAX_LENGTH,
  feedbackPage,
} from '../../../src/app/services/feedback-page';
import type { components } from '../../api/schema';
import { account, api } from '../../app-services';
import { messageForError, unwrap } from '../../http/http-error';
import { authGuard } from '../../session/guards';
// The shared card's styles first and the page's own after them, as Angular's `styleUrls` load
// them: where both set a property of the same element, the page's own wins.
import authPage from '../../shared/auth-page/auth-page.module.css';
import styles from './feedback.module.css';
import { moduleClasses } from '../../shared/class-names';
import { AppLink } from '../../shared/link/app-link';
import { routerLinkPath } from '../../shared/link/router-href';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { useValue } from '../../store';
import type { Route } from './+types/feedback';

const cx = moduleClasses(authPage, styles);

/** Angular's `authGuard`, before the page is drawn (`session/guards.ts`). */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

export type SendFeedbackRequest = components['schemas']['SendFeedbackRequest'];
type FeedbackType = SendFeedbackRequest['type'];

/** POST /api/v1/feedback (Angular's `FeedbackService.send`). */
export async function sendFeedback(request: SendFeedbackRequest): Promise<void> {
  await unwrap(api.POST('/api/v1/feedback', { body: request }));
}

// Angular's Signal Forms rules for the two fields, as plain functions: each gives its message
// when the value breaks it, and a field shows its messages once it has been left or the form sent.

/** Signal Forms' `required` on a text: only an empty value breaks it. */
function required(value: string, message: string): string | null {
  return value === '' ? message : null;
}

/** Signal Forms' `maxLength`, which an empty value never breaks. */
function maxLength(value: string, max: number, message: string): string | null {
  return value !== '' && value.length > max ? message : null;
}

function titleErrors(title: string): string[] {
  return [
    required(title, 'Summary is required.'),
    maxLength(
      title,
      FEEDBACK_TITLE_MAX_LENGTH,
      `Summary is limited to ${FEEDBACK_TITLE_MAX_LENGTH} characters.`,
    ),
  ].filter((message) => message !== null);
}

function descriptionErrors(description: string): string[] {
  return [
    required(description, 'Details are required.'),
    maxLength(
      description,
      FEEDBACK_DESCRIPTION_MAX_LENGTH,
      'Details are limited to 5,000 characters.',
    ),
  ].filter((message) => message !== null);
}

const EMPTY = { type: 'BUG' as FeedbackType, title: '', description: '' };
const UNTOUCHED = { title: false, description: false };

/**
 * The feedback form, a bug report or a feature request: Angular's `FeedbackComponent`
 * (`src/app/feedback/`). Signed in only, so a reply has an address to go to.
 */
export function FeedbackPage({
  send = sendFeedback,
}: {
  /** Sends the report; the BFF's, unless a spec stands in for it. */
  readonly send?: (request: SendFeedbackRequest) => Promise<void>;
}) {
  useValue(account.snapshot);
  const email = account.email();
  const [searchParams] = useSearchParams();
  // Where the footer link was clicked, which is the page a bug report is most likely about. Read
  // once, as Angular read the route's snapshot.
  const [page] = useState(() => feedbackPage(searchParams.get('from')));

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [model, setModel] = useState(EMPTY);
  const [touched, setTouched] = useState(UNTOUCHED);
  const errors = {
    title: titleErrors(model.title),
    description: descriptionErrors(model.description),
  };

  const setType = (type: FeedbackType) => setModel((current) => ({ ...current, type }));

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // Signal Forms' `submit` refuses a second submission while one is under way.
    if (isLoading) {
      return;
    }
    setTouched({ title: true, description: true });
    if (errors.title.length > 0 || errors.description.length > 0) {
      return;
    }
    setLoading(true);
    setErrorMessage(null);
    const { type, title, description } = model;
    try {
      await send({ type, title, description, page });
      setSubmitted(true);
    } catch (error) {
      setErrorMessage(
        messageForError(error, "Couldn't send your feedback. Try again in a moment."),
      );
    } finally {
      setLoading(false);
    }
  }

  function sendAnother() {
    setModel(EMPTY);
    setTouched(UNTOUCHED);
    setSubmitted(false);
  }

  return (
    <app-feedback className={authPage['host']}>
      <div className={cx('auth-container')}>
        <div className={cx('auth-card', 'feedback-card')}>
          {submitted && (
            <>
              <h1 className={cx('auth-title')}>Feedback sent</h1>
              <p className={cx('auth-subtitle')}>{`Thanks. Replies go to ${email ?? ''}.`}</p>
              <div className={cx('feedback-actions')}>
                <AppLink className={cx('btn', 'btn-primary')} to={routerLinkPath(page ?? '/')}>
                  Done
                </AppLink>
                <button type="button" className={cx('btn', 'btn-secondary')} onClick={sendAnother}>
                  Send another
                </button>
              </div>
            </>
          )}
          {/* Where Angular's `@if` keeps the anchor its first branch is drawn before, the form's
              after it. Sending removes the focused button with the form, and a browser's next Tab
              starts from where it was: past the sent view drawn before this, as in Angular, so
              Tab goes on to the footer. */}
          <template />
          {!submitted && (
            <>
              <h1 className={cx('auth-title')}>Send Feedback</h1>
              {/* One text node, as Angular's interpolation writes it: split, the line lays out a
                  fraction of a pixel apart. */}
              <p className={cx('auth-subtitle')}>
                {`Report a bug or suggest a feature. Replies go to ${email ?? ''}.`}
              </p>

              <form onSubmit={(event) => void onSubmit(event)} noValidate>
                <fieldset className={cx('form-group', 'feedback-type')}>
                  <legend>Type</legend>
                  <label>
                    <input
                      type="radio"
                      name="type"
                      checked={model.type === 'BUG'}
                      onChange={() => setType('BUG')}
                    />
                    {' Bug '}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="type"
                      checked={model.type === 'FEATURE'}
                      onChange={() => setType('FEATURE')}
                    />
                    {' Feature request '}
                  </label>
                </fieldset>

                <div className={cx('form-group')}>
                  <label htmlFor="title">Summary</label>
                  <input
                    id="title"
                    type="text"
                    maxLength={FEEDBACK_TITLE_MAX_LENGTH}
                    required
                    className={
                      (errors.title.length > 0 && touched.title && cx('invalid')) || undefined
                    }
                    value={model.title}
                    onChange={(event) => {
                      const title = event.target.value;
                      setModel((current) => ({ ...current, title }));
                    }}
                    onBlur={() => setTouched((current) => ({ ...current, title: true }))}
                  />
                  {touched.title &&
                    errors.title.map((message) => (
                      <span key={message} className={cx('field-error')}>
                        {message}
                      </span>
                    ))}
                </div>

                <div className={cx('form-group')}>
                  <label htmlFor="description">Details</label>
                  <textarea
                    id="description"
                    rows={7}
                    placeholder={
                      model.type === 'BUG'
                        ? 'Describe the bug you encountered.'
                        : 'Describe the feature you want us to implement.'
                    }
                    maxLength={FEEDBACK_DESCRIPTION_MAX_LENGTH}
                    required
                    className={
                      (errors.description.length > 0 && touched.description && cx('invalid')) ||
                      undefined
                    }
                    value={model.description}
                    onChange={(event) => {
                      const description = event.target.value;
                      setModel((current) => ({ ...current, description }));
                    }}
                    onBlur={() => setTouched((current) => ({ ...current, description: true }))}
                  ></textarea>
                  {touched.description &&
                    errors.description.map((message) => (
                      <span key={message} className={cx('field-error')}>
                        {message}
                      </span>
                    ))}
                </div>

                {errorMessage && <div className={cx('error-banner')}>{errorMessage}</div>}

                <button
                  type="submit"
                  className={cx('btn', 'btn-primary', 'btn-block', 'btn-lg')}
                  disabled={isLoading}
                >
                  {isLoading ? <LoadingIndicator variant="inline" label="Sending" /> : 'Send'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </app-feedback>
  );
}

/** Angular's `<app-feedback>` page. */
export default function Feedback() {
  return <FeedbackPage />;
}
