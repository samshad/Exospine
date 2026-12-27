import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Dialog, DialogContent, DialogTitle } from '../dialog';
import { pressOverlay, pressToast } from './press-outside';

function renderDialog(className?: string) {
  render(
    <Dialog open>
      <DialogContent className={className} aria-describedby={undefined}>
        <DialogTitle>Title</DialogTitle>
      </DialogContent>
    </Dialog>,
  );
  return screen.getByRole('dialog');
}

function renderWithOutsidePress(onInteractOutside: (event: Event) => void) {
  const onOpenChange = vi.fn();
  render(
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} onInteractOutside={onInteractOutside}>
        <DialogTitle>Title</DialogTitle>
      </DialogContent>
    </Dialog>,
  );
  return onOpenChange;
}

describe('DialogContent', () => {
  it('keeps its width when the caller passes no class', () => {
    expect(renderDialog()).toHaveClass('grid-cols-1');
  });

  it('lets a column class from the caller win', () => {
    const dialog = renderDialog('grid-cols-2');
    expect(dialog).toHaveClass('grid-cols-2');
    expect(dialog).not.toHaveClass('grid-cols-1');
  });

  it('stays open on a press on a toast and still tells the caller', async () => {
    const onInteractOutside = vi.fn();
    const onOpenChange = renderWithOutsidePress(onInteractOutside);
    await pressToast();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onInteractOutside).toHaveBeenCalled();
  });

  it('closes on a press beside it', async () => {
    const onOpenChange = renderWithOutsidePress(vi.fn());
    await pressOverlay('dialog-overlay');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('lets the caller keep it open on a press beside it', async () => {
    const onOpenChange = renderWithOutsidePress((event) => {
      event.preventDefault();
    });
    await pressOverlay('dialog-overlay');
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
