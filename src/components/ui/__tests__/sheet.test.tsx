import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Sheet, SheetContent, SheetTitle } from '../sheet';
import { pressOverlay, pressToast } from './press-outside';

function renderSheet() {
  const onOpenChange = vi.fn();
  const onInteractOutside = vi.fn();
  render(
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined} onInteractOutside={onInteractOutside}>
        <SheetTitle>Filters</SheetTitle>
      </SheetContent>
    </Sheet>,
  );
  return { onOpenChange, onInteractOutside };
}

describe('SheetContent', () => {
  it('stays open on a press on a toast and still tells the caller', async () => {
    const { onOpenChange, onInteractOutside } = renderSheet();
    await pressToast();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onInteractOutside).toHaveBeenCalled();
  });

  it('closes on a press beside it', async () => {
    const { onOpenChange, onInteractOutside } = renderSheet();
    await pressOverlay('sheet-overlay');
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onInteractOutside).toHaveBeenCalled();
  });
});
