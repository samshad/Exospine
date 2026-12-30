/** Two filings of Q3 2026 for the same return, and what the Tax page shows of them (plan §11, B9). */
import type { CivilDate, TaxFiling, UtcMillis } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

import { figure } from './tax-payment';
import { q3 } from './tax-filing-screen';
import { testTaxFiling } from '@/db/testing/tax-filing-fixture';

/** The older one: $150.00 collected, $30.00 paid, so $120.00 is owed. */
export const OLDER: Partial<TaxFiling> = {
  filedOn: '2026-10-10' as CivilDate,
  note: 'Ref A',
  filedFigures: [figure(15000, 3000)],
  createdAt: 1000 as UtcMillis,
  updatedAt: 1000 as UtcMillis,
};
/** The newer one: $30.00 collected, $100.00 paid, so $70.00 comes back. */
export const NEWER: Partial<TaxFiling> = {
  filedOn: '2026-10-20' as CivilDate,
  note: 'Ref B',
  filedFigures: [figure(3000, 10000)],
  createdAt: 2000 as UtcMillis,
  updatedAt: 2000 as UtcMillis,
};

export const older = (id: string, over: Partial<TaxFiling> = {}) =>
  q3({ ...OLDER, ...over, id: id as TaxFiling['id'] });
export const newer = (id: string, over: Partial<TaxFiling> = {}) =>
  q3({ ...NEWER, ...over, id: id as TaxFiling['id'] });

/** What a filing is, in the columns a test reads back. */
export const stored = (id: string, over: Partial<TaxFiling>) => {
  const filing = testTaxFiling(id, over);
  return { id, filedOn: filing.filedOn, figures: filing.filedFigures };
};

type User = ReturnType<typeof userEvent.setup>;

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The name of one filing's button, when the filing is told apart by `mark`. */
export const marked = (words: string, ...mark: string[]) =>
  new RegExp(`^${[`${words}, Q3 2026, all business Books`, ...mark].map(escape).join('\\W+')}$`);
export const alone = (words: string) => `${words}, Q3 2026, all business Books`;

export const button = async (name: string | RegExp) =>
  within(await report()).findByRole<HTMLButtonElement>('button', { name });

/** The accessible names of the filings' buttons, in the order they stand. */
export const filingButtons = async () =>
  within(await report())
    .queryAllByRole('button', { name: /^(Edit Filing|Unmark|Record payment|Record refund), / })
    .map((each) => each.getAttribute('aria-label') ?? each.textContent);

export const tileName = async (name: RegExp) => {
  const tile = await within(await report()).findByRole('button', { name: /^Q3 2026, / });
  await waitFor(() => {
    expect(tile).toHaveAccessibleName(name);
  });
};

const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });

/** Opens the Record window of one filing's button, reads the offered amount and leaves it. */
export async function offered(user: User, name: string | RegExp) {
  await user.click(await button(name));
  const dialog = await screen.findByRole('dialog');
  const amount = (await within(dialog).findByLabelText<HTMLInputElement>('Amount')).value;
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await closed();
  return amount;
}

/** Opens one filing's Edit window, reads its date and note and leaves it. */
export async function editing(user: User, name: string | RegExp) {
  await user.click(await button(name));
  const dialog = await screen.findByRole('dialog', { name: 'Edit Filing (Q3 2026)' });
  const value = (label: string) => within(dialog).getByLabelText<HTMLInputElement>(label).value;
  const read = [value('Pick a date'), value('Confirmation number or note (optional)')];
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await closed();
  return read;
}

export async function unmark(user: User, name: string | RegExp) {
  await user.click(await button(name));
  await screen.findByText('Filing unmarked.');
}

/** Saves what one filing's Record window offers. */
export async function saveOffered(user: User, name: string | RegExp) {
  await user.click(await button(name));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByLabelText('Amount');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await closed();
}

/** Changes one filing's note in its Edit window and saves. */
export async function saveNote(user: User, name: string | RegExp, note: string) {
  await user.click(await button(name));
  const dialog = await screen.findByRole('dialog', { name: 'Edit Filing (Q3 2026)' });
  const field = within(dialog).getByLabelText('Confirmation number or note (optional)');
  await user.clear(field);
  await user.type(field, note);
  await user.click(within(dialog).getByRole('button', { name: 'Save Changes' }));
  await closed();
}

/** All of the page that belongs to one filing: the most that holds its Unmark and no other. */
export async function blockOf(unmarkName: string | RegExp) {
  let block: HTMLElement = await button(unmarkName);
  const unmarks = (of: HTMLElement) =>
    within(of).queryAllByRole('button', { name: /^Unmark, / }).length;
  while (block.parentElement !== null && unmarks(block.parentElement) === 1) {
    block = block.parentElement;
  }
  return block;
}
