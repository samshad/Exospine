import type { Statement } from '@/db';
import type { CivilDate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const HEADER = 'date,title,amount,currency,type,category_name,account,book,paid,subcategory_name';

/** A posted sale of the Business Book "Shop" unless `over` says otherwise. */
function row(
  date: string,
  title: string,
  over: {
    category?: string;
    subcategory?: string;
    account?: string;
    book?: string;
    paid?: string;
  } = {},
): string {
  const { category = 'Salary', account = 'Business Chequing', book = 'Shop', paid = 'yes' } = over;
  const { subcategory = '' } = over;
  return `${date},${title},113.00,CAD,,${category},${account},${book},${paid},${subcategory}`;
}

/** Uploads `rows` over the seeded filings (Q3 2026 unless given) and waits for the check. */
async function importCheck(
  rows: readonly string[],
  seeded: readonly Statement[] = [taxFiling('q3')],
) {
  const app = openFiled('/settings/data-backup/import', taxSeed(...seeded));
  await screen.findByRole('heading', { name: 'Import CSV' });
  const csv = [HEADER, ...rows].join('\n');
  await app.user.upload(
    screen.getByLabelText('Choose CSV file'),
    new File([csv], 'bank.csv', { type: 'text/csv' }),
  );
  const confirm = await screen.findByRole('button', { name: 'Confirm Import' });
  await waitFor(() => {
    expect(confirm).toBeEnabled();
  });
  const stored = () =>
    app.rows<{ title: string; account_id: string }>(
      'SELECT title, account_id FROM entries ORDER BY title',
    );
  const titles = async () => (await stored()).map((entry) => entry.title);
  return { ...app, confirm, stored, titles };
}

const question = () => screen.findByRole('dialog', { name: 'Change a filed return?' });
const done = () => screen.findByRole('heading', { name: 'Import Complete' });
const noQuestion = () => {
  expect(screen.queryByRole('dialog', { name: 'Change a filed return?' })).not.toBeInTheDocument();
};

describe('CSV import into a filed period', () => {
  it('asks once, with the covered count and the periods; "Import anyway" imports every row', async () => {
    const april = taxFiling('april', {
      periodStart: '2026-04-01' as CivilDate,
      periodEnd: '2026-04-30' as CivilDate,
    });
    const { user, confirm, titles } = await importCheck(
      [
        row('2026-04-10', 'a'),
        row('2026-08-10', 'b'),
        row('2026-08-11', 'c', { book: 'Home' }),
        row('2026-11-05', 'd'),
      ],
      [taxFiling('q3'), april],
    );
    await user.click(confirm);
    const asked = await question();
    expect(asked).toHaveTextContent(
      '2 entries are dated inside Apr 2026, Q3 2026, which you already filed. Importing them changes those returns.',
    );
    expect(within(asked).getByRole('button', { name: 'Go back' })).toBeInTheDocument();
    expect(await titles()).toEqual([]);
    await user.click(within(asked).getByRole('button', { name: 'Import anyway' }));
    expect(await done()).toBeInTheDocument();
    expect(screen.getByText(/Saved 4 entries \(0 skipped\)\./)).toBeInTheDocument();
    expect(await titles()).toEqual(['a', 'b', 'c', 'd']);
    noQuestion();
  });

  it('counts an Entry in a Book and a Category that the file itself adds', async () => {
    const { user, confirm, titles } = await importCheck([
      row('2026-08-10', 'a', { book: 'Studio', category: 'Pottery classes' }),
    ]);
    await user.click(confirm);
    expect(await question()).toHaveTextContent(
      'This entry is dated inside Q3 2026, which you already filed. Importing it changes that return.',
    );
    expect(await titles()).toEqual([]);
  });

  it('wraps the long name of a new Book, Category and Subcategory on the check', async () => {
    const book = 'B'.repeat(100);
    const category = 'C'.repeat(40);
    await importCheck([row('2026-08-10', 'a', { book, category, subcategory: 'S'.repeat(40) })]);
    expect(screen.getByText(book)).toHaveClass(
      'max-w-full',
      'min-w-0',
      'shrink',
      'rounded-lg',
      'whitespace-normal',
      'wrap-anywhere',
    );
    const name = screen.getByText(category);
    expect(name).toHaveClass('wrap-anywhere');
    expect(name.parentElement).toHaveClass('min-w-0');
    expect(screen.getByText(/^Subcategories:/)).toHaveClass('wrap-anywhere');
  });

  it('"Go back" writes nothing, shows no error and keeps the check with its Account mapping', async () => {
    const { user, confirm, titles, stored } = await importCheck([
      row('2026-08-10', 'a', { account: 'Till' }),
    ]);
    const mapping = screen.getByRole('combobox', { name: 'Account mapping for Till' });
    await user.click(mapping);
    await user.click(await screen.findByRole('option', { name: /Business Chequing/ }));
    await user.click(confirm);
    await user.click(within(await question()).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(confirm).toBeEnabled();
    });
    expect(screen.getByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/you went back/)).not.toBeInTheDocument();
    expect(mapping).toHaveTextContent('Business Chequing');
    expect(await titles()).toEqual([]);

    await user.click(confirm);
    await user.click(within(await question()).getByRole('button', { name: 'Import anyway' }));
    expect(await done()).toBeInTheDocument();
    expect(await stored()).toEqual([{ title: 'a', account_id: 'biz' }]);
  });

  it('holds the button as "Importing…" while asking, and gives it the focus back', async () => {
    const { user, confirm } = await importCheck([row('2026-08-10', 'a')]);
    await user.click(confirm);
    const asked = await question();
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveTextContent('Importing…');
    await user.click(within(asked).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(confirm).toHaveFocus();
    });
    expect(confirm).toBeEnabled();
    expect(confirm).toHaveTextContent('Confirm Import');
  });

  /** Outside Q3 2026, in Home, and not yet paid: none of these is on a return. */
  const UNCOVERED = [
    row('2026-11-05', 'a'),
    row('2026-08-10', 'b', { book: 'Home' }),
    row('2026-08-12', 'c', { paid: 'no' }),
  ];

  // Guard only: red when `useCsvImport` judges every row as Posted.
  it('imports a file with no covered Entry without a question', async () => {
    const { user, confirm, titles } = await importCheck(UNCOVERED);
    await user.click(confirm);
    expect(await done()).toBeInTheDocument();
    expect(await titles()).toEqual(['a', 'b', 'c']);
    noQuestion();
  });

  it('asks under the same filing when the file has one more row inside it', async () => {
    const { user, confirm } = await importCheck([...UNCOVERED, row('2026-08-13', 'd')]);
    await user.click(confirm);
    expect(await question()).toHaveTextContent(
      '1 entry is dated inside Q3 2026, which you already filed. Importing it changes that return.',
    );
  });

  it('shows the usual error and writes nothing when the filings cannot be read', async () => {
    const { user, confirm, titles, fail } = await importCheck([row('2026-08-10', 'a')]);
    fail('tax_filings');
    await user.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent('unreadable');
    expect(screen.getByRole('heading', { name: 'Import Check' })).toBeInTheDocument();
    expect(await titles()).toEqual([]);
    noQuestion();
  });
});
