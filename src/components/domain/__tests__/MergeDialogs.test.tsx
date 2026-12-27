import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MergeConfirmDialog } from '../MergeConfirmDialog';
import { MergePickerDialog } from '../MergePickerDialog';

describe('MergePickerDialog', () => {
  it('lists rows with detail and trailing content and selects the value', async () => {
    const onSelect = vi.fn();
    render(
      <MergePickerDialog
        open
        title='Merge "Food" into'
        emptyText="None."
        options={[
          { key: 'a', value: 'A', label: 'Savings', detail: '•••• 1234', trailing: <b>$5</b> },
          { key: 'b', value: 'B', label: 'Cash' },
        ]}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Merge "Food" into')).toBeInTheDocument();
    expect(screen.getByText('•••• 1234')).toBeInTheDocument();
    expect(screen.getByText('$5')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Cash/ }));
    expect(onSelect).toHaveBeenCalledWith('B');
  });

  it('shows the empty text and Cancel when there are no options', async () => {
    const onClose = vi.fn();
    render(
      <MergePickerDialog
        open
        title="T"
        emptyText="Nothing to merge into."
        options={[]}
        onSelect={vi.fn()}
        onClose={onClose}
      />,
    );
    expect(screen.getByText('Nothing to merge into.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('renders nothing while closed', () => {
    render(
      <MergePickerDialog
        open={false}
        title="T"
        emptyText="x"
        options={[]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByText('T')).toBeNull();
  });
});

function confirm(over: Partial<React.ComponentProps<typeof MergeConfirmDialog>> = {}) {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(
    <MergeConfirmDialog
      open
      title='Merge into "Food"?'
      body="Everything moves."
      lines={['2 transfers removed.']}
      merging={false}
      ready
      onConfirm={onConfirm}
      onClose={onClose}
      {...over}
    />,
  );
  return { onConfirm, onClose };
}

describe('MergeConfirmDialog', () => {
  it('shows title, body, extra lines and the irreversible note', async () => {
    const { onConfirm } = confirm();
    expect(screen.getByText('Merge into "Food"?')).toBeInTheDocument();
    expect(screen.getByText('Everything moves.')).toBeInTheDocument();
    expect(screen.getByText('2 transfers removed.')).toBeInTheDocument();
    expect(screen.getByText("This can't be undone.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Merge' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('disables Merge until ready', () => {
    confirm({ ready: false });
    expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled();
  });

  it('disables Merge and Cancel while merging', () => {
    confirm({ merging: true });
    expect(screen.getByRole('button', { name: 'Merge' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});
