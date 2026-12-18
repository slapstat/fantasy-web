import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './dialog';

// What Angular's hand-built dialogs do, which this one matches: they have no spec of their own,
// each dialog's spec pins its own Escape (avatar-crop-dialog, spreadsheet-import-dialog).

function Host({
  onEscape,
  focusIn = false,
}: {
  readonly onEscape?: () => void;
  readonly focusIn?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <Dialog
          labelledBy="title"
          backdropClassName="dialog-backdrop"
          className="dialog-card"
          onEscape={onEscape}
          initialFocus={focusIn ? field : undefined}
          returnFocus={focusIn}
        >
          <h2 id="title">Position your picture</h2>
          <input ref={field} aria-label="Name" />
          <button type="button" onClick={() => setOpen(false)}>
            Close
          </button>
        </Dialog>
      )}
    </>
  );
}

describe('Dialog', () => {
  it('is a modal dialog named by its heading, on a backdrop of its own', async () => {
    render(<Host />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    const dialog = screen.getByRole('dialog', { name: 'Position your picture' });
    expect(dialog.getAttribute('aria-modal')).toEqual('true');
    expect(dialog.className).toEqual('dialog-card');
    expect(dialog.parentElement?.className).toEqual('dialog-backdrop');
  });

  it('answers Escape anywhere on the page, and only Escape on its own', async () => {
    const onEscape = vi.fn();
    render(<Host onEscape={onEscape} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    fireEvent.keyDown(document.body, { key: 'Escape', shiftKey: true });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onEscape).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape alone where it is given nothing to do', async () => {
    render(<Host />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    fireEvent.keyDown(document.body, { key: 'Escape' });

    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  // check-backdrop-clicks.sh: a dialog closes by its own buttons.
  it('stays open on a click on the backdrop', async () => {
    const onEscape = vi.fn();
    render(<Host onEscape={onEscape} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    await userEvent.click(document.querySelector('.dialog-backdrop')!);

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onEscape).not.toHaveBeenCalled();
  });

  it('leaves the focus where it was, as Angular dialogs do', async () => {
    render(<Host />);
    const opener = screen.getByRole('button', { name: 'Open' });

    await userEvent.click(opener);

    expect(document.activeElement).toBe(opener);
  });

  it('moves the focus in, and back to the opener on closing, where it is asked to', async () => {
    render(<Host focusIn />);
    const opener = screen.getByRole('button', { name: 'Open' });

    await userEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }));

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.activeElement).toBe(opener);
  });
});
