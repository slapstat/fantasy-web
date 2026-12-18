import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Notice, type NoticeProps } from './notice';

// The icon stands in by name, as ng-mocks' query for Angular's IconComponent reads its `name()`.
vi.mock('../icon/icon', () => ({
  Icon: ({ name, size, className }: { name: string; size: number; className?: string }) => (
    <app-icon data-name={name} data-size={size} className={className} />
  ),
}));

describe('Notice', () => {
  function renderNotice(props: NoticeProps = {}): HTMLElement {
    const { container } = render(<Notice {...props}>Something to say</Notice>);
    return container.querySelector('app-notice') as HTMLElement;
  }

  function iconName(host: HTMLElement): string | undefined {
    return host.querySelector('app-icon')?.getAttribute('data-name') ?? undefined;
  }

  // The stylesheet keys every tone and shape off these, so they are the component's contract
  // with its own CSS rather than an implementation detail.
  it('says its tone and its shape in classes, which is what the stylesheet reads', () => {
    const host = renderNotice({ tone: 'error', variant: 'inline' });

    expect(host.classList.contains('notice')).toBe(true);
    expect(host.classList.contains('notice--error')).toBe(true);
    expect(host.classList.contains('notice--inline')).toBe(true);
    expect(host.classList.contains('notice--warning')).toBe(false);
    expect(host.classList.contains('notice--boxed')).toBe(false);
  });

  it('is a boxed info notice when told nothing, the quietest thing it can be', () => {
    const host = renderNotice();

    expect(host.classList.contains('notice--info')).toBe(true);
    expect(host.classList.contains('notice--boxed')).toBe(true);
  });

  it.each([
    ['info', 'info'],
    ['warning', 'alert-triangle'],
    ['error', 'alert-triangle'],
  ] as const)('draws %s with its own glyph', (tone, expected) => {
    expect(iconName(renderNotice({ tone }))).toEqual(expected);
  });

  // The off-season banner is the case: a warning by colour, drawn with an info glyph, because
  // the icon says what the message is about where the tone says how loud it is.
  it('lets a caller name a glyph that its tone would not have chosen', () => {
    expect(iconName(renderNotice({ tone: 'warning', icon: 'info' }))).toEqual('info');
  });

  it('draws no glyph at all when asked not to, for a notice that reads as prose', () => {
    const host = renderNotice({ showIcon: false });

    expect(host.querySelector('app-icon')).toBeNull();
  });

  // Tone and role are deliberately separate: a warning that has sat on the page since it loaded
  // is not something a screen reader should interrupt for.
  it('takes its role from the caller rather than from its tone', () => {
    expect(renderNotice({ tone: 'error' }).getAttribute('role')).toEqual('status');
    expect(renderNotice({ tone: 'info', role: 'alert' }).getAttribute('role')).toEqual('alert');
  });

  it('draws the glyph at 16 in a box and at 14 on a line, beside the body it projects', () => {
    const boxed = renderNotice();
    const inline = renderNotice({ variant: 'inline' });

    expect(boxed.querySelector('app-icon')?.getAttribute('data-size')).toEqual('16');
    expect(boxed.querySelector('app-icon')?.classList.contains('notice__icon')).toBe(true);
    expect(inline.querySelector('app-icon')?.getAttribute('data-size')).toEqual('14');
    expect(boxed.querySelector('.notice__body')?.textContent).toEqual('Something to say');
  });
});
