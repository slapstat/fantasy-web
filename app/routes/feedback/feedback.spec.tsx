import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../http/http-error';
import { renderAt } from '../../testing/render-at';
import { signIn } from '../../testing/session';
import { FeedbackPage, type SendFeedbackRequest } from './feedback';

// Angular's feedback.spec.ts, case for case. Where Angular's spec sets the form's values and calls
// its methods, this one types into the fields and presses the buttons that set and call them.

describe('FeedbackPage', () => {
  const send = vi.fn<(request: SendFeedbackRequest) => Promise<void>>();

  /** The form at `/feedback`, from the page `from` (the footer link's query). */
  const setup = (from: string | null = '/draft') => {
    send.mockReset();
    send.mockResolvedValue(undefined);
    signIn({}, 'manager@example.com');
    const query = from ? `?from=${encodeURIComponent(from)}` : '';
    return renderAt(<FeedbackPage send={send} />, '/feedback' + query);
  };

  const summary = () => screen.getByLabelText<HTMLInputElement>('Summary');
  const details = () => screen.getByLabelText<HTMLTextAreaElement>('Details');

  /** Puts `title` and `description` in the form, as pasting them in would. */
  const fill = (title: string, description: string) => {
    const view = setup();
    fireEvent.change(summary(), { target: { value: title } });
    fireEvent.change(details(), { target: { value: description } });
    return view;
  };

  const submit = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
  };

  const sent = () => screen.queryByRole('heading', { name: 'Feedback sent' }) !== null;

  describe('from a page', () => {
    it('says where the reply will go', () => {
      const { container } = setup('/draft');

      expect(container.querySelector('h1 + p')?.textContent).toContain('manager@example.com');
    });

    it('asks for the bug or the feature, whichever is picked', async () => {
      setup('/draft');

      expect(details().placeholder).toEqual('Describe the bug you encountered.');

      await userEvent.click(screen.getByRole('radio', { name: 'Feature request' }));

      expect(details().placeholder).toEqual('Describe the feature you want us to implement.');
    });

    it('sends a bug report with the page it came from', async () => {
      fill('Board freezes', 'It froze on pick 3.');

      await submit();

      expect(send).toHaveBeenCalledWith({
        type: 'BUG',
        title: 'Board freezes',
        description: 'It froze on pick 3.',
        page: '/draft',
      });
      expect(sent()).toEqual(true);
    });

    it('sends a feature request when that is picked', async () => {
      fill('Dark mode', 'Please.');
      await userEvent.click(screen.getByRole('radio', { name: 'Feature request' }));

      await submit();

      expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'FEATURE' }));
    });

    it('does not send without a summary and details', async () => {
      fill('', '');

      await submit();

      expect(send).not.toHaveBeenCalled();
      expect(sent()).toEqual(false);
    });

    it('does not send a summary over the cap the BFF enforces', async () => {
      fill('x'.repeat(121), 'd');

      await submit();

      expect(send).not.toHaveBeenCalled();
    });

    // What the reader typed stays in the form, so a retry costs them nothing.
    it('keeps the message and says it was not sent when the BFF fails', async () => {
      const { container } = fill('Board freezes', 'It froze.');
      send.mockRejectedValue(new HttpError(400, '/api/v1/feedback'));

      await submit();

      expect(sent()).toEqual(false);
      expect(container.querySelector('[data-slot="alert"]')?.textContent).toEqual(
        "Couldn't send your feedback. Try again in a moment.",
      );
      expect(details().value).toEqual('It froze.');
    });

    // Not in Angular's spec: the link is written as Angular's `routerLink` writes the page.
    it('goes back to the page it came from, as a path of this site', async () => {
      setup('//elsewhere.example');
      fireEvent.change(summary(), { target: { value: 'Board freezes' } });
      fireEvent.change(details(), { target: { value: 'It froze.' } });

      await submit();

      expect(screen.getByRole('link', { name: 'Done' }).getAttribute('href')).toBe(
        '/elsewhere.example',
      );
    });

    it('starts over empty for another report', async () => {
      fill('Board freezes', 'It froze.');
      await submit();

      await userEvent.click(screen.getByRole('button', { name: 'Send another' }));

      expect(sent()).toEqual(false);
      expect(summary().value).toEqual('');
    });
  });

  describe('with a page that carries a query string', () => {
    beforeEach(() => {
      send.mockReset();
    });

    it('sends only the path', async () => {
      setup('/reset-password?token=live');
      fireEvent.change(summary(), { target: { value: 'Reset link' } });
      fireEvent.change(details(), { target: { value: 'It expired.' } });

      await submit();

      expect(send).toHaveBeenCalledWith(expect.objectContaining({ page: '/reset-password' }));
    });
  });

  // Not in Angular's spec: when Signal Forms shows a field's message, which the port keeps.
  describe("a field's message", () => {
    const messages = (container: HTMLElement) =>
      [...container.querySelectorAll('[data-slot="field-error"]')].map(
        (error) => error.textContent,
      );

    it('waits until the field is left, then follows what it holds', async () => {
      const { container } = setup();

      await userEvent.click(summary());
      expect(messages(container)).toEqual([]);

      await userEvent.tab();
      expect(messages(container)).toEqual(['Summary is required.']);
      expect(summary().getAttribute('aria-invalid')).toBe('true');

      // Back to the summary, which leaves the details on the way.
      await userEvent.type(summary(), 'Board freezes');
      expect(messages(container)).toEqual(['Details are required.']);
      expect(summary().getAttribute('aria-invalid')).toBeNull();
    });

    it('shows on every field once the form is sent, and stops at the caps', async () => {
      const { container } = setup();

      await submit();

      expect(messages(container)).toEqual(['Summary is required.', 'Details are required.']);
      expect(summary().maxLength).toBe(120);
      expect(details().maxLength).toBe(5000);
      fireEvent.change(summary(), { target: { value: 'x'.repeat(121) } });
      expect(messages(container)).toEqual([
        'Summary is limited to 120 characters.',
        'Details are required.',
      ]);
    });
  });
});
