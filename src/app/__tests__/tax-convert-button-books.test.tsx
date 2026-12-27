// @vitest-environment jsdom
/** "Make it a tax payment" ticks no period of another business Book (#706). */
import { bookSeed, testBook } from '@/db/testing';
import type { BookId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { BUTTON, expense, HOME, openConvert, SHOP } from './helpers/tax-convert';
import { q3 } from './helpers/tax-filing-screen';
import { figure } from './helpers/tax-payment';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const STUDIO = 'studio' as BookId;

const open = async (over: Parameters<typeof expense>[0], bookId: BookId | null) => {
  const app = await openConvert(expense(over), {
    filed: false,
    seed: [
      ...bookSeed([testBook({ id: STUDIO, name: 'Studio' })]),
      q3({ bookId, filedFigures: [figure(12000, 0)] }),
    ],
  });
  await app.press(BUTTON);
  return app;
};

it('ticks nothing for Shop when only Studio has tax left, and takes a pick by hand', async () => {
  const app = await open({ bookId: SHOP }, STUDIO);
  const studio = screen.getByRole('radio', { name: /Studio/ });
  expect(studio).not.toBeChecked();

  await app.press('Save');
  expect(screen.getByRole('group', { name: 'Tax period' })).toHaveAccessibleDescription(
    'Choose a tax period',
  );
  expect(await app.kind()).toBe('standard');

  await app.user.click(studio);
  await app.press('Save');
  expect(await app.row()).toMatchObject({ kind: 'tax-settlement', tax_filing_id: 'q3' });
});

it('ticks a period for all business Books, Shop among them', async () => {
  await open({ bookId: SHOP }, null);
  expect(screen.getByRole('radio')).toBeChecked();
});

it('ticks as before for a Home expense', async () => {
  await open({ bookId: HOME }, STUDIO);
  expect(screen.getByRole('radio')).toBeChecked();
});
