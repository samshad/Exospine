import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { type EditorControls, EditorDialog } from '../EditorDialog';

const discard = { open: false, saving: false, keepEditing: vi.fn(), discard: vi.fn() };

const editorBase: EditorControls = {
  status: 'ready',
  saving: false,
  save: vi.fn(),
  cancel: vi.fn(),
  discard,
};

function setup(over: Partial<Parameters<typeof EditorDialog>[0]> = {}) {
  const onCancel = vi.fn();
  const onSave = vi.fn();
  const controls: EditorControls = {
    status: 'ready',
    saving: false,
    save: onSave,
    cancel: onCancel,
    discard,
  };
  const view = render(
    <EditorDialog
      title="Edit thing"
      loadFailed={null}
      closeLabel="Close"
      editor={controls}
      formRef={createRef<HTMLFormElement>()}
      fallbackFocus="#name"
      discardMessage="You have unsaved changes."
      extra={<p>extra bit</p>}
      {...over}
    >
      <input id="name" aria-label="Name" />
    </EditorDialog>,
  );
  return { onCancel, onSave, unmount: view.unmount };
}

const overlay = () => document.querySelector('[data-slot="dialog-overlay"]');
const footer = () => document.querySelector('[data-slot="dialog-footer"]');
const dialog = () => screen.getByRole('dialog');

async function pressOn(element: () => Element | null) {
  // The dialog listens for outside presses from the next tick.
  await new Promise((resolve) => setTimeout(resolve));
  const target = element();
  if (target === null) throw new Error('nothing to press');
  await userEvent.click(target);
}

describe('EditorDialog', () => {
  it('shows the title, fields and extra, and saves or cancels', async () => {
    const { onCancel, onSave } = setup();
    expect(screen.getByRole('heading', { name: 'Edit thing' })).toBeInTheDocument();
    expect(screen.getByText('extra bit')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('saves on Enter in a field', async () => {
    const { onSave } = setup();
    await userEvent.type(screen.getByLabelText('Name'), 'x{Enter}');
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('disables Save while saving, and Cancel too', () => {
    setup({ editor: { ...editorBase, saving: true } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('leaves the focus where it stands when a save ends', async () => {
    // A question on top, with a field of its own: outside the editor's content, and not trapped.
    const shown = (saving: boolean) => (
      <EditorDialog
        title="Edit thing"
        loadFailed={null}
        closeLabel="Close"
        editor={{ ...editorBase, saving }}
        formRef={createRef<HTMLFormElement>()}
        fallbackFocus="#name"
        extra={
          <Dialog open modal={false}>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Question</DialogTitle>
              <input aria-label="Other" />
            </DialogContent>
          </Dialog>
        }
      >
        <input id="name" aria-label="Name" />
      </EditorDialog>
    );
    const view = render(shown(true));
    const other = screen.getByLabelText('Other');
    await userEvent.click(other);
    expect(other).toHaveFocus();
    view.rerender(shown(false));
    expect(other).toHaveFocus();
  });

  it('disables Save until the status is ready', () => {
    setup({ editor: { ...editorBase, status: 'loading' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('disables Save when blocked by a data condition', () => {
    setup({ saveBlocked: true });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows only the load-failed text and a close button', async () => {
    const { onCancel } = setup({ loadFailed: 'Could not open it.' });
    expect(screen.getByText('Could not open it.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows Close instead of Cancel and Save when read-only', () => {
    setup({ readOnly: true });
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('shows the Discard prompt with its message', () => {
    setup({ editor: { ...editorBase, discard: { ...discard, open: true } } });
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    expect(screen.getByText('Keep Editing')).toBeInTheDocument();
  });

  it('has no press guard and closes on a press outside by default', async () => {
    const { onCancel } = setup();
    expect(dialog()).not.toHaveClass('*:press-guard');
    await pressOn(overlay);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('holds back presses on every part of the dialog with pressGuard', () => {
    setup({ pressGuard: true });
    expect(dialog()).toHaveClass('*:press-guard');
    // Not on the dialog itself: that would replace its entry animation.
    expect(dialog()).not.toHaveClass('press-guard');
    expect(footer()).not.toHaveClass('press-guard');
  });

  it('keeps the load-failed dialog free of the press guard', () => {
    setup({ pressGuard: true, loadFailed: 'Could not open it.' });
    expect(dialog()).not.toHaveClass('*:press-guard');
  });

  it('stays open on a press outside without closeOnOutsidePress', async () => {
    const { onCancel } = setup({ closeOnOutsidePress: false });
    await pressOn(overlay);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'stays open on a press on a toast, closeOnOutsidePress %s',
    async (closeOnOutsidePress) => {
      const toaster = document.body.appendChild(document.createElement('div'));
      toaster.setAttribute('data-sonner-toaster', '');
      toaster.style.pointerEvents = 'auto';
      try {
        const { onCancel } = setup({ closeOnOutsidePress });
        await pressOn(() => toaster);
        expect(onCancel).not.toHaveBeenCalled();
      } finally {
        toaster.remove();
      }
    },
  );

  it('hands the close focus to onCloseAutoFocus', async () => {
    const onCloseAutoFocus = vi.fn();
    const { unmount } = setup({ onCloseAutoFocus });
    expect(onCloseAutoFocus).not.toHaveBeenCalled();
    unmount();
    await waitFor(() => {
      expect(onCloseAutoFocus).toHaveBeenCalledTimes(1);
    });
  });

  const title = () => screen.getByRole('heading', { name: 'Edit thing' });

  it('keeps the title clear of the corner close', () => {
    setup();
    expect(title()).toHaveClass('px-4', 'sm:pl-0');
  });

  it.each([{ loadFailed: 'Could not open it.' }, { readOnly: true }])(
    'leaves the title alone with no corner close (%o)',
    (over) => {
      setup(over);
      expect(title()).not.toHaveClass('px-4');
      expect(title()).not.toHaveClass('sm:pl-0');
    },
  );

  it('wraps a long unbroken word in the title', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Edit thing' })).toHaveClass(
      'min-w-0',
      'wrap-anywhere',
    );
  });
});
