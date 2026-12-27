/** "Use original date" in the editor of a loan row (#700): off where the Date is locked. */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { KeptApp } from './helpers/kept-editor';
import { openLoanApp } from './helpers/linked-held';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

// i1 is the Principal row, i2 the first waiting Installment.
it.each([
  ['i1', false],
  ['i2', true],
])('row %s: the button is on: %s', async (id, isOn) => {
  opened = await openLoanApp();
  await opened.go(`/entries/${id}`);
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit entry' }));
  await opened.settle();
  const original = dialog.getByRole('button', { name: 'Use original date' });
  if (isOn) expect(original).toBeEnabled();
  else expect(original).toBeDisabled();
});
