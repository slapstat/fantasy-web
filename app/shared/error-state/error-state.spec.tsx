import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RequestTimeoutError } from '../../../src/app/interceptors/request-policy';
import { FAILURE_ON_OUR_SIDE_MESSAGE, HttpError } from '../../http/http-error';
import { ErrorState, type ErrorStateProps } from './error-state';

const failed = (status: number) => new HttpError(status, '/api/v1/projections');

describe('ErrorState', () => {
  const shownMessage = (props: ErrorStateProps): string | undefined => {
    const { container } = render(<ErrorState {...props} />);
    return container.querySelector('.state-message')?.textContent?.trim();
  };

  it('renders the given title and message', () => {
    const { container } = render(<ErrorState title="Could not load" message="Please try again." />);

    expect(container.querySelector('.state-title')?.textContent?.trim()).toEqual('Could not load');
    expect(container.querySelector('.state-message')?.textContent?.trim()).toEqual(
      'Please try again.',
    );
  });

  // Angular writes a static `title="…"` on the element as well as into the input, and every page
  // gives it one that way: the browser shows it as the box's tooltip.
  it('writes a given title on its host, as Angular does with the attribute', () => {
    const { container } = render(<ErrorState title="Could not load" />);

    expect(container.querySelector('app-error-state')?.getAttribute('title')).toEqual(
      'Could not load',
    );
  });

  it('writes no title on its host when given none', () => {
    const { container } = render(<ErrorState />);

    expect(container.querySelector('app-error-state')?.hasAttribute('title')).toBe(false);
    expect(container.querySelector('.state-title')?.textContent?.trim()).toEqual(
      'Something went wrong',
    );
  });

  it.each([500, 502, 503, 504])('says the problem is ours for a %i', (status) => {
    expect(
      shownMessage({ message: 'Check your connection and try again.', error: failed(status) }),
    ).toEqual(FAILURE_ON_OUR_SIDE_MESSAGE);
  });

  it('says the problem is ours when the server never answered', () => {
    expect(
      shownMessage({
        message: 'Check your connection and try again.',
        error: new RequestTimeoutError('GET', '/api/v1/projections', 20_000),
      }),
    ).toEqual(FAILURE_ON_OUR_SIDE_MESSAGE);
  });

  it('keeps the connection message for a failed request while the browser is offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    expect(
      shownMessage({ message: 'Check your connection and try again.', error: failed(0) }),
    ).toEqual('Check your connection and try again.');
  });

  it('keeps the given message for a failure the server answered', () => {
    expect(
      shownMessage({ message: 'Check your connection and try again.', error: failed(404) }),
    ).toEqual('Check your connection and try again.');
  });

  it('emits retry when the button is clicked', async () => {
    const retry = vi.fn();
    const { container } = render(<ErrorState onRetry={retry} />);

    const button = container.querySelector('button');
    expect(button).not.toBeNull();
    await userEvent.click(button!);

    expect(retry).toHaveBeenCalledOnce();
  });

  it('hides the retry button when not retryable', () => {
    const { container } = render(<ErrorState retryable={false} />);

    expect(container.querySelector('button')).toBeNull();
  });
});
