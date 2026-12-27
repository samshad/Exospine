import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  type Account,
  buildImportPlan,
  detectCsvFormat,
  HOME_BOOK_ID,
  parseAccountId,
  parseCsvText,
  parseCurrencyCode,
  utcMillis,
} from '@/domain';

import { ImportCheckStep } from '../components/ImportCheckStep';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const usd = mustOk(parseCurrencyCode('USD'));

function visa(id: string, last4: string | null, isClosed = false): Account {
  return {
    id: mustOk(parseAccountId(id)),
    name: 'Visa',
    type: 'credit-card',
    last4,
    currency: usd,
    defaultBookId: HOME_BOOK_ID,
    colour: null,
    sortOrder: 0,
    isDefault: false,
    isClosed,
  };
}

const accounts = [visa('v1', '9999'), visa('v2', null), visa('v3', '5555', true)];

const HEADER = 'account,account_last4,amount,currency,date,kind';
const ONE_VISA = 'Visa,1234,-5.00,USD,2026-03-01,standard';

function renderCheck(
  rows: readonly string[] = [ONE_VISA],
  saved: readonly Account[] = accounts,
  errors: { contextError?: string; saveError?: string } = {},
) {
  const table = mustOk(parseCsvText([HEADER, ...rows].join('\n')));
  const plan = buildImportPlan({
    table,
    format: detectCsvFormat(table).format,
    existingBooks: [],
    existingAccounts: saved,
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(1000),
    generateId: () => 'gen',
  });
  render(
    <ImportCheckStep
      fileName="visa.csv"
      format="v1"
      plan={plan}
      existingAccounts={saved}
      isContextLoading={false}
      contextError={errors.contextError ?? null}
      isSaving={false}
      isHeld={false}
      kept={{ kept: false, unsavedCount: 0 }}
      isReadingAgain={false}
      saveError={errors.saveError ?? null}
      onUpdateOverrides={vi.fn()}
      onBackToMap={vi.fn()}
      onConfirmImport={vi.fn()}
      onReset={vi.fn()}
    />,
  );
}

describe('ImportCheckStep Account list (#693 item 7)', () => {
  it('tells Accounts of one name apart by their last 4 digits', async () => {
    const user = userEvent.setup();
    renderCheck();

    await user.click(screen.getByRole('combobox', { name: 'Account mapping for Visa ••1234' }));

    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Create new Account: Visa (USD ••1234)',
      'Visa (USD ••9999)',
      'Visa (USD)',
      'Visa (USD ••5555) (Closed)',
    ]);
  });

  it('tells two new Accounts of one name apart in the closed pickers', () => {
    renderCheck([ONE_VISA, 'Visa,4321,-6.00,USD,2026-03-02,standard'], []);

    expect(screen.getAllByRole('combobox', { name: /^Account mapping for Visa/ })).toHaveLength(2);
    expect(
      screen.getByRole('combobox', { name: 'Account mapping for Visa ••1234' }),
    ).toHaveTextContent('Create new Account: Visa (USD ••1234)');
    expect(
      screen.getByRole('combobox', { name: 'Account mapping for Visa ••4321' }),
    ).toHaveTextContent('Create new Account: Visa (USD ••4321)');
  });

  it('wraps a long chosen Account, so its digits are never cut off', () => {
    renderCheck();

    const trigger = screen.getByRole('combobox', { name: 'Account mapping for Visa ••1234' });
    expect(trigger).toHaveClass(
      'whitespace-normal',
      'wrap-anywhere',
      'data-[size=default]:h-auto',
      '*:data-[slot=select-value]:line-clamp-none',
    );
    expect(trigger).not.toHaveClass('whitespace-nowrap');
    expect(trigger).not.toHaveClass('*:data-[slot=select-value]:line-clamp-1');
  });
});

/** Whether `first` stands before `second` on the page. */
function isBefore(first: Node, second: Node): boolean {
  return (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

describe('ImportCheckStep failure texts (#700)', () => {
  const details = () => screen.getByTestId('count-entries-to-save');
  const confirm = () => screen.getByRole('button', { name: 'Confirm Import' });

  it('says why an import was refused after the details, just above Confirm', () => {
    renderCheck([ONE_VISA], accounts, { saveError: 'Nothing was imported.' });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Nothing was imported.');
    expect(isBefore(details(), alert)).toBe(true);
    expect(isBefore(alert, confirm())).toBe(true);
  });

  it('keeps a failed read of the saved data above the details', () => {
    renderCheck([ONE_VISA], accounts, { contextError: 'read failed' });

    expect(isBefore(screen.getByRole('alert'), details())).toBe(true);
  });

  it('shows both once, each in its place and with one look', () => {
    renderCheck([ONE_VISA], accounts, {
      contextError: 'read failed',
      saveError: 'Nothing was imported.',
    });

    const alerts = screen.getAllByRole('alert');
    expect(alerts.map((alert) => alert.textContent)).toEqual([
      'read failed',
      'Nothing was imported.',
    ]);
    const [read, refused] = alerts as [HTMLElement, HTMLElement];
    expect(isBefore(read, details())).toBe(true);
    expect(isBefore(details(), refused)).toBe(true);
    expect(isBefore(refused, confirm())).toBe(true);
    expect(refused.className).toBe(read.className);
  });
});
