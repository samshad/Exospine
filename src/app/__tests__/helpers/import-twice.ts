import { act, screen, waitFor, within } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './kept-app';

/** A bank file: no ids, so every plan gives its rows new ones. */
export const BANK_FILE = [
  'Date,Description,Amount',
  '2026-12-01,Rent,-900.00',
  '2026-12-02,Fuel,-60.00',
];
/** An Exospine file with ids. */
export const ID_FILE = [
  'id,account,amount,currency,date,kind,direction,status,title',
  'x1,Cash,-900.00,CAD,2026-12-01,standard,outflow,posted,Rent',
  'x2,Cash,-60.00,CAD,2026-12-02,standard,outflow,posted,Fuel',
];
export const SECOND_FILE = ['Date,Description,Amount', '2026-12-05,Groceries,-30.00'];

/** The import page over storage that can refuse, with the steps of a person and what they meet. */
export async function openImport() {
  const app = await openKeptApp('/settings/data-backup/import', []);
  const pick = async (lines: readonly string[], name = 'bank.csv') => {
    await app.user.upload(
      await screen.findByLabelText('Choose CSV file'),
      new File([lines.join('\n')], name, { type: 'text/csv' }),
    );
    const next = screen.queryByRole('button', { name: 'Continue to Import Check' });
    if (next !== null) await app.user.click(next);
    await screen.findByRole('heading', { name: 'Import Check' });
  };
  const confirmButton = () => screen.getByRole('button', { name: /Confirm Import|Importing/ });
  const confirm = async () => {
    await waitFor(() => {
      expect(confirmButton()).toBeEnabled();
    });
    await app.user.click(screen.getByRole('button', { name: 'Confirm Import' }));
    await app.settle();
  };
  const titles = async () =>
    (await app.query<{ title: string }>('SELECT title FROM entries ORDER BY title')).map(
      (row) => row.title,
    );
  /** The app's own retry comes round. */
  const wait30s = async () => {
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    await app.settle();
  };
  const button = (name: string) => screen.findByRole('button', { name });
  /** "Import Complete" with the counts of the Confirm that was stored. */
  const done = async (added: number, skipped = 0) => {
    await screen.findByRole('heading', { name: 'Import Complete' });
    const noun = added === 1 ? 'entry' : 'entries';
    expect(
      screen.getByText(`Saved ${String(added)} ${noun} (${String(skipped)} skipped).`),
    ).toBeVisible();
  };
  /** The kept line of the page itself, beside the one of the banner. */
  const keptLine = () => {
    const page = screen
      .getByRole('heading', { name: 'Import CSV' })
      .closest<HTMLElement>('section');
    if (page === null) throw new Error('no page');
    return within(page).queryByText(KEPT_LINE);
  };
  /** Kept: Confirm is off, the page says why in one line, and no "retrying" alert stands beside it. */
  const expectHeld = async () => {
    await waitFor(() => {
      expect(keptLine()).toBeVisible();
    });
    expect(confirmButton()).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  };
  return {
    ...app,
    pick,
    confirm,
    confirmButton,
    titles,
    wait30s,
    button,
    done,
    keptLine,
    expectHeld,
  };
}
