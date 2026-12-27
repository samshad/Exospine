import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { DeleteDialog, type DeleteDialogProps } from '../DeleteDialog';

function renderDialog(props: Partial<DeleteDialogProps> = {}) {
  const onClose = vi.fn();
  const onSelect = vi.fn();
  render(
    <MemoryRouter>
      <DeleteDialog
        open
        title={'Can\'t delete "Travel"'}
        message="12 entries use it."
        onClose={onClose}
        actions={[
          { key: 'archive', label: 'Archive instead', variant: 'default', onSelect },
          { key: 'entries', label: 'Show entries', variant: 'outline', to: '/entries' },
        ]}
        {...props}
      />
    </MemoryRouter>,
  );
  return { onClose, onSelect };
}

describe('DeleteDialog', () => {
  it('shows the title, message, note and Cancel first then the actions', () => {
    renderDialog({ note: 'Deleted ones can be removed.' });
    expect(screen.getByRole('heading', { name: 'Can\'t delete "Travel"' })).toBeInTheDocument();
    expect(screen.getByText('12 entries use it.')).toBeInTheDocument();
    expect(screen.getByText('Deleted ones can be removed.')).toBeInTheDocument();
    const names = [...screen.getByRole('dialog').querySelectorAll('button, a')].map(
      (el) => el.textContent,
    );
    expect(names).toEqual(['Cancel', 'Archive instead', 'Show entries']);
  });

  it('shows an optional subtitle under the title, before the message', () => {
    renderDialog({ subtitle: 'Loan to Sam' });
    const header = screen.getByRole('heading', { name: 'Can\'t delete "Travel"' }).parentElement;
    expect([...(header?.children ?? [])].map((el) => el.textContent)).toEqual([
      'Can\'t delete "Travel"',
      'Loan to Sam',
      '12 entries use it.',
    ]);
  });

  it('runs an action and closes from Cancel and from a link action', async () => {
    const user = userEvent.setup();
    const { onClose, onSelect } = renderDialog();
    await user.click(screen.getByRole('button', { name: 'Archive instead' }));
    expect(onSelect).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Show entries' })).toHaveAttribute('href', '/entries');
  });

  it('stacks buttons with 44px targets and wraps long text', () => {
    renderDialog();
    for (const name of ['Cancel', 'Archive instead']) {
      expect(screen.getByRole('button', { name })).toHaveClass('min-h-[44px]', 'sm:min-h-0');
    }
    expect(screen.getByText('12 entries use it.')).toHaveClass('min-w-0', 'wrap-anywhere');
    expect(screen.getByRole('button', { name: 'Cancel' }).parentElement).toHaveClass(
      'flex-col-reverse',
    );
  });

  it('names the closing button from cancelLabel, and still closes', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog({ cancelLabel: 'Go back' });
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('draws the closing button as outline unless told otherwise', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute(
      'data-variant',
      'outline',
    );
  });

  it('draws the closing button in cancelVariant', () => {
    renderDialog({ cancelVariant: 'default' });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute(
      'data-variant',
      'default',
    );
  });

  const pressOutside = async (props: Partial<DeleteDialogProps> = {}) => {
    const user = userEvent.setup();
    const { onClose } = renderDialog(props);
    // The dialog listens for outside presses from the next tick.
    await new Promise((resolve) => setTimeout(resolve));
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    if (overlay === null) throw new Error('no overlay');
    await user.click(overlay);
    return onClose;
  };

  it('closes on a press outside unless told otherwise', async () => {
    expect(await pressOutside()).toHaveBeenCalledOnce();
  });

  it('stays open on a press outside without closeOnOutsidePress', async () => {
    expect(await pressOutside({ closeOnOutsidePress: false })).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  // fireEvent gives false for a prevented press.
  it('selects no word on the second half of a double press with pressGuard', () => {
    renderDialog({ pressGuard: true });
    expect(fireEvent.mouseDown(screen.getByRole('dialog'), { detail: 1 })).toBe(true);
    expect(fireEvent.mouseDown(screen.getByRole('dialog'), { detail: 2 })).toBe(false);
  });

  it('leaves a double press alone without pressGuard', () => {
    renderDialog();
    expect(fireEvent.mouseDown(screen.getByRole('dialog'), { detail: 2 })).toBe(true);
  });

  it('disables buttons while busy', () => {
    renderDialog({ busy: true });
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Archive instead' })).toBeDisabled();
  });

  it('renders nothing when closed', () => {
    renderDialog({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
