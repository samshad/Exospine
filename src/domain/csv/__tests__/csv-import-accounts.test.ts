import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID } from '../../books/book';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode } from '../../money/currency-code';
import { buildImportPlan, detectCsvFormat, parseCsvText, type ImportPlan } from '../index';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const usd = mustOk(parseCurrencyCode('USD'));
const eur = mustOk(parseCurrencyCode('EUR'));

function account(id: string, name: string, over: Partial<Account> = {}): Account {
  return {
    id: mustOk(parseAccountId(id)),
    name,
    type: 'cash',
    last4: null,
    currency: usd,
    defaultBookId: HOME_BOOK_ID,
    colour: null,
    sortOrder: 0,
    isDefault: false,
    isClosed: false,
    ...over,
  };
}

function planFor(lines: readonly string[], existingAccounts: readonly Account[]): ImportPlan {
  const table = mustOk(parseCsvText(lines.join('\n')));
  const { format, bankMap } = detectCsvFormat(table);
  let seq = 0;
  return buildImportPlan({
    table,
    format,
    ...(format === 'bank' ? { bankMap } : {}),
    existingBooks: [],
    existingAccounts,
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

const cash = account('acc-cash', 'Cash', { isDefault: true });

describe('matching a file Account by its last 4 digits (#693 item 7)', () => {
  const matched = (last4: string, accounts: readonly Account[]) =>
    planFor(
      [
        'account,account_last4,amount,currency,date,kind',
        `Visa,${last4},-5.00,USD,2026-03-01,standard`,
      ],
      accounts,
    ).accountMappings.map((m) => m.matchedAccountId);
  const v9999 = account('v9999', 'Visa', { last4: '9999' });
  const v5555 = account('v5555', 'Visa', { last4: '5555' });
  const vNone = account('v-none', 'Visa');
  const vClosed = account('v-closed', 'Visa', { last4: '1234', isClosed: true });

  it('does not match an Account with other last 4 digits', () => {
    expect(matched('1234', [v9999])).toEqual([null]);
  });

  it('prefers an Account without last 4 digits to one with other digits', () => {
    expect(matched('1234', [v9999, vNone])).toEqual([vNone.id]);
  });

  it('matches by name when one side has no last 4 digits', () => {
    expect(matched('1234', [vNone])).toEqual([vNone.id]);
    expect(matched('', [v9999])).toEqual([v9999.id]);
  });

  it('matches the same digits, also on a closed Account', () => {
    expect(matched('1234', [v9999, vClosed])).toEqual([vClosed.id]);
  });

  it('takes the first of several Accounts when none has the file digits or lack of them', () => {
    expect(matched('', [v9999, v5555])).toEqual([v9999.id]);
    expect(matched('', [v5555, v9999])).toEqual([v5555.id]);
  });
});

describe('last 4 digits that a spreadsheet changed (#693)', () => {
  const planWith = (last4: string, accounts: readonly Account[]) =>
    planFor(
      [
        'account,account_last4,amount,currency,date,kind',
        `Visa,${last4},-5.00,USD,2026-03-01,standard`,
      ],
      accounts,
    );

  it.each(['0042', '42'])('finds the Account saved with %s when the file says 42', (saved) => {
    const visa = account('v42', 'Visa', { last4: saved });
    const other = account('v9999', 'Visa', { last4: '9999' });
    const plan = planWith('42', [other, visa]);
    expect(plan.entriesToSave.map((e) => e.accountId)).toEqual([visa.id]);
    expect(plan.accountsToCreate).toEqual([]);
  });

  it.each([
    ['42', '0042'],
    ['0', null],
    ['x1234', null],
    ['12345', null],
  ])('makes an Account from %s that the editor accepts', (cell, last4) => {
    expect(planWith(cell, []).accountsToCreate.map((a) => a.last4)).toEqual([last4]);
  });
});

describe('a bare $ in the money cells (#693)', () => {
  it.each([
    {
      name: 'tax_amount',
      lines: [
        'account,amount,currency,date,kind,tax_rate,tax_amount',
        'Cash,-$20.00,,2026-03-01,standard,11,$2.00',
      ],
      read: { amount: 2000, taxAmount: 200 },
    },
    {
      name: 'equivalent_amount',
      lines: [
        'account,amount,currency,date,kind,equivalent_amount,equivalent_currency',
        'Cash,-20.00,USD,2026-03-01,standard,$27.00,CAD',
      ],
      read: { equivalentAmount: 2700, equivalentCurrency: 'CAD' },
    },
    {
      name: 'cad_value',
      lines: ['account,amount,currency,date,cad_value', 'Cash,-20.00,USD,2026-03-01,$27.00'],
      read: { equivalentAmount: 2700, equivalentCurrency: 'CAD' },
    },
    {
      name: 'an amount whose row names USD',
      lines: ['account,amount,currency,date,kind', 'Cash,-$20.00,USD,2026-03-01,standard'],
      read: { amount: 2000, direction: 'outflow' },
    },
  ])('reads it in $name', ({ lines, read }) => {
    const plan = planFor(lines, [cash]);
    expect(plan.skippedRows).toEqual([]);
    expect(plan.entriesToSave).toMatchObject([read]);
  });

  it.each([
    {
      name: 'amount',
      lines: ['account,amount,currency,date,kind', 'Euro,-$20.00,EUR,2026-03-01,standard'],
    },
    {
      name: 'tax_amount',
      lines: [
        'account,amount,currency,date,kind,tax_rate,tax_amount',
        'Euro,-20.00,EUR,2026-03-01,standard,11,$2.00',
      ],
    },
    {
      name: 'equivalent_amount',
      lines: [
        'account,amount,currency,date,kind,equivalent_amount,equivalent_currency',
        'Cash,-20.00,USD,2026-03-01,standard,$18.00,EUR',
      ],
    },
  ])('is not read as euros in $name: the row is skipped', ({ lines }) => {
    const plan = planFor(lines, [cash]);
    expect(plan.entriesToSave).toEqual([]);
    expect(plan.skippedRows).toHaveLength(1);
    expect(plan.skippedRows[0]).toContain('Unclear currency in amount');
  });

  it('is not read for an Account in euros that a blank row takes', () => {
    const euro = account('acc-eur', 'Euro', { currency: eur });
    const plan = planFor(
      ['account,amount,currency,date,kind', 'Euro,-$20.00,,2026-03-01,standard'],
      [euro],
    );
    expect(plan.entriesToSave).toEqual([]);
    expect(plan.skippedRows[0]).toContain('Unclear currency in amount');
  });
});

describe('an Equivalent that cannot be right (#693 item 8)', () => {
  it.each([
    { name: 'its own currency', cells: '20.00,USD' },
    { name: 'zero', cells: '0.00,CAD' },
    { name: 'minus zero', cells: '-0.00,CAD' },
  ])('saves the row without an Equivalent of $name, and says nothing', ({ cells }) => {
    const plan = planFor(
      [
        'account,amount,currency,date,kind,category name,equivalent_amount,equivalent_currency',
        `Cash,-20.00,USD,2026-03-01,standard,Food,${cells}`,
      ],
      [cash],
    );
    expect(plan.entriesToSave).toMatchObject([
      { amount: 2000, equivalentAmount: null, equivalentCurrency: null },
    ]);
    expect(plan.skippedRows).toEqual([]);
    expect(plan.notes).toEqual([]);
  });

  it('drops a cad_value of zero', () => {
    const plan = planFor(
      ['account,amount,currency,date,cad_value', 'Cash,-20.00,USD,2026-03-01,0.00'],
      [cash],
    );
    expect(plan.entriesToSave).toMatchObject([
      { equivalentAmount: null, equivalentCurrency: null },
    ]);
  });
});

describe('minus on a second money cell (#693, as it is today)', () => {
  it.each([
    {
      name: 'tax_amount',
      lines: [
        'account,amount,currency,date,kind,tax_rate,tax_amount',
        'Cash,-20.00,USD,2026-03-01,standard,11,-2.00',
      ],
      read: { taxAmount: 200 },
    },
    {
      name: 'equivalent_amount',
      lines: [
        'account,amount,currency,date,kind,equivalent_amount,equivalent_currency',
        'Cash,-20.00,USD,2026-03-01,standard,-27.00,CAD',
      ],
      read: { equivalentAmount: 2700 },
    },
  ])('is dropped from $name', ({ lines, read }) => {
    expect(planFor(lines, [cash]).entriesToSave).toMatchObject([read]);
  });
});
