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
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button, buttonVariants } from '~/components/ui/button';
import { Card, CardContent, CardHeader } from '~/components/ui/card';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { RadioGroup, RadioGroupItem } from '~/components/ui/radio-group';
import { Spinner } from '~/components/ui/spinner';
import { Textarea } from '~/components/ui/textarea';
import '../../styles.css';
import { AppLink } from '../../shared/link/app-link';
import { routerLinkPath } from '../../shared/link/router-href';
import { useValue } from '../../store';
import type { Route } from './+types/feedback';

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
 * The feedback form, a bug report or a feature request. Signed in only, so a reply has an address to go to.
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

  const titleInvalid = touched.title && errors.title.length > 0;
  const descriptionInvalid = touched.description && errors.description.length > 0;

  return (
    <div data-ds className="flex shrink-0 grow flex-col items-center justify-center p-4 sm:p-8">
      <Card className="w-full max-w-140">
        {submitted && (
          <>
            <CardHeader>
              <h1 className="type-headline">Feedback sent</h1>
              <p className="text-sm text-muted-foreground">{`Thanks. Replies go to ${email ?? ''}.`}</p>
            </CardHeader>
            <CardContent className="flex-row flex-wrap">
              <AppLink className={buttonVariants()} to={routerLinkPath(page ?? '/')}>
                Done
              </AppLink>
              <Button variant="outline" onClick={sendAnother}>
                Send another
              </Button>
            </CardContent>
          </>
        )}
        {/* Where Angular's `@if` keeps the anchor its first branch is drawn before, the form's
            after it. Sending removes the focused button with the form, and a browser's next Tab
            starts from where it was: past the sent view drawn before this, as in Angular, so
            Tab goes on to the footer. */}
        <template />
        {!submitted && (
          <>
            <CardHeader>
              <h1 className="type-headline">Send Feedback</h1>
              <p className="text-sm text-muted-foreground">
                {`Report a bug or suggest a feature. Replies go to ${email ?? ''}.`}
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={(event) => void onSubmit(event)} noValidate>
                <FieldGroup>
                  <FieldSet>
                    <FieldLegend variant="label">Type</FieldLegend>
                    <RadioGroup
                      name="type"
                      className="flex flex-wrap gap-x-6"
                      value={model.type}
                      onValueChange={(type: FeedbackType) => setType(type)}
                    >
                      <Field orientation="horizontal" className="w-auto">
                        <RadioGroupItem id="type-bug" value="BUG" />
                        <FieldLabel htmlFor="type-bug">Bug</FieldLabel>
                      </Field>
                      <Field orientation="horizontal" className="w-auto">
                        <RadioGroupItem id="type-feature" value="FEATURE" />
                        <FieldLabel htmlFor="type-feature">Feature request</FieldLabel>
                      </Field>
                    </RadioGroup>
                  </FieldSet>

                  <Field data-invalid={titleInvalid || undefined}>
                    <FieldLabel htmlFor="title">Summary</FieldLabel>
                    <Input
                      id="title"
                      type="text"
                      maxLength={FEEDBACK_TITLE_MAX_LENGTH}
                      required
                      aria-invalid={titleInvalid || undefined}
                      aria-describedby={titleInvalid ? 'title-error' : undefined}
                      value={model.title}
                      onChange={(event) => {
                        const title = event.target.value;
                        setModel((current) => ({ ...current, title }));
                      }}
                      onBlur={() => setTouched((current) => ({ ...current, title: true }))}
                    />
                    {titleInvalid && (
                      <FieldError
                        id="title-error"
                        errors={errors.title.map((message) => ({ message }))}
                      />
                    )}
                  </Field>

                  <Field data-invalid={descriptionInvalid || undefined}>
                    <FieldLabel htmlFor="description">Details</FieldLabel>
                    <Textarea
                      id="description"
                      className="min-h-44"
                      placeholder={
                        model.type === 'BUG'
                          ? 'Describe the bug you encountered.'
                          : 'Describe the feature you want us to implement.'
                      }
                      maxLength={FEEDBACK_DESCRIPTION_MAX_LENGTH}
                      required
                      aria-invalid={descriptionInvalid || undefined}
                      aria-describedby={descriptionInvalid ? 'description-error' : undefined}
                      value={model.description}
                      onChange={(event) => {
                        const description = event.target.value;
                        setModel((current) => ({ ...current, description }));
                      }}
                      onBlur={() => setTouched((current) => ({ ...current, description: true }))}
                    />
                    {descriptionInvalid && (
                      <FieldError
                        id="description-error"
                        errors={errors.description.map((message) => ({ message }))}
                      />
                    )}
                  </Field>

                  {errorMessage && (
                    <Alert variant="destructive" role="alert">
                      <AlertDescription>{errorMessage}</AlertDescription>
                    </Alert>
                  )}

                  <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
                    {isLoading ? (
                      <>
                        <Spinner data-icon="inline-start" aria-hidden="true" />
                        Sending
                      </>
                    ) : (
                      'Send'
                    )}
                  </Button>
                </FieldGroup>
              </form>
            </CardContent>
          </>
        )}
      </Card>
    </div>
  );
}

/** The page at `/feedback`. */
export default function Feedback() {
  return <FeedbackPage />;
}
