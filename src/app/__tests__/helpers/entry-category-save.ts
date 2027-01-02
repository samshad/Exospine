/** Saving the Entry form and opening the stored Entry again, for the Category choice tests (#987). */
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { type App, choice, entryForm } from './category-picker';

export const ROWS =
  'SELECT id, category_id, subcategory_id, amount, occurred_on, title, note, account_id, book_id FROM entries';

/** Presses Save, waits for the form to close and returns the one stored row. */
export async function saveOne(app: App, form: HTMLElement) {
  await app.user.click(within(form).getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: /^(New|Edit) entry$/ })).not.toBeInTheDocument();
  });
  const rows = await app.query(ROWS);
  expect(rows).toHaveLength(1);
  return { ...rows[0] };
}

/** After a Reload on the stored Entry: the Category choice of its form. */
export async function reopened(app: App, id: unknown) {
  app.reload(`/entries/${String(id)}`);
  return choice(await entryForm('Edit entry'));
}

/** The rows of the "More" dialog, in their order, as they are read out. */
export const rowsIn = (place: HTMLElement) =>
  within(place)
    .getAllByRole('listitem')
    .map((item) => {
      const button = within(item).getByRole('button');
      return button.getAttribute('aria-label') ?? button.textContent;
    });
