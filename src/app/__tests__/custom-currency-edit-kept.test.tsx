/** An edit of a Custom Currency that is kept or held back: nothing typed or pressed goes wrong. */
import { pressAt } from '@/test/press-at';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LIST_READ } from './helpers/custom-currency';
import { editing, LOCKED, REFUSED, shown, USED_BY_ACCOUNT } from './helpers/custom-currency-dialog';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const saveButton = () => screen.getByRole('button', { name: 'Save' });

it('a double press on an edit that is held back leaves the reason on the screen', async () => {
  const app = await editing('2');
  await app.meanwhile([USED_BY_ACCOUNT]);
  pressAt(saveButton(), 100, 100);
  await waitFor(() => {
    expect(screen.getByText(LOCKED)).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });
  pressAt(saveButton(), 100, 100, 2);
  await app.settle();
  expect(await app.stored()).toBe(0);
  expect(shown()).toEqual(REFUSED);
});

it('nothing can be typed while an edit is kept, because the dialog closes by itself', async () => {
  const app = await editing('2');
  app.refuse();
  await app.save();
  await app.settle();
  for (const field of ['Code', 'Name', 'Symbol', 'Decimal places']) {
    expect(screen.getByLabelText(field)).toBeDisabled();
  }
  await app.meanwhile([USED_BY_ACCOUNT]);
  await app.mend();
  expect(screen.getByLabelText('Name')).toBeEnabled();
});

it('a kept edit that lands after the page was left stops no press on the next page', async () => {
  const app = await editing('2');
  app.refuse();
  await app.save();
  await app.settle();
  await app.go('/settings');
  await app.mend();
  expect(await app.stored()).toBe(2);
  const heard = vi.fn();
  const target = screen.getByRole('main');
  target.addEventListener('click', heard);
  pressAt(target, 5, 5);
  expect(heard).toHaveBeenCalledOnce();
});

it('a locked field shows the stored decimals when the check of a held back edit fails', async () => {
  const app = await editing('2');
  await app.meanwhile([USED_BY_ACCOUNT]);
  app.failNext(3, LIST_READ.source, 1);
  await app.save();
  await act(() => vi.advanceTimersByTimeAsync(2000));
  await app.settle();
  expect(await app.stored()).toBe(0);
  expect(shown()).toEqual(REFUSED);
});
