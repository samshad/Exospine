import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Dialog, DialogContent, DialogTitle } from '../dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../tooltip';

function DeleteWithQuestion() {
  const [open, setOpen] = useState(false);
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Delete loan"
            onClick={() => {
              setOpen(true);
            }}
          />
        </TooltipTrigger>
        <TooltipContent>Delete loan</TooltipContent>
      </Tooltip>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Delete?</DialogTitle>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
            }}
          >
            Cancel
          </button>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}

function setup() {
  render(<DeleteWithQuestion />);
  return { user: userEvent.setup(), opener: screen.getByRole('button', { name: 'Delete loan' }) };
}

describe('the label of an icon button', () => {
  it('stays closed when a press on Cancel gives the focus back', async () => {
    const { user, opener } = setup();
    // jsdom calls this focus visible; a browser does not after a tap or a click.
    const matches = opener.matches.bind(opener);
    vi.spyOn(opener, 'matches').mockImplementation(
      (selector) => selector !== ':focus-visible' && matches(selector),
    );
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('opens when Cancel by keyboard gives the focus back', async () => {
    const { user, opener } = setup();
    await user.tab();
    await user.keyboard('{Enter}');
    screen.getByRole('button', { name: 'Cancel' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Delete loan');
  });

  it('opens by hovering', async () => {
    const { user, opener } = setup();
    await user.hover(opener);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Delete loan');
  });

  it('opens by Tab', async () => {
    const { user, opener } = setup();
    await user.tab();
    expect(opener).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Delete loan');
  });
});
