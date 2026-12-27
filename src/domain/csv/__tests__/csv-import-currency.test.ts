import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID } from '../../books/book';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode, type CurrencyCode } from '../../money/currency-code';
import {
  applyImportEdits,
  buildImportPlan,
  detectCsvFormat,
  parseCsvText,
  type ImportPlan,
} from '../index';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const usd = mustOk(parseCurrencyCode('USD'));
const jpy = mustOk(parseCurrencyCode('JPY'));
const kwd = mustOk(parseCurrencyCode('KWD'));
const eur = mustOk(parseCurrencyCode('EUR'));
const cad = mustOk(parseCurrencyCode('CAD'));

function account(id: string, currency: CurrencyCode, isDefault = true): Account {
  return {
    id: mustOk(parseAccountId(id)),
    name: 'Cash',
    type: 'cash',
    last4: null,
    currency,
    defaultBookId: HOME_BOOK_ID,
    colour: null,
    sortOrder: 0,
    isDefault,
    isClosed: false,
  };
}

function planFor(
  lines: readonly string[],
  existingAccounts: readonly Account[],
  mainCurrency: CurrencyCode = usd,
): ImportPlan {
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
    mainCurrency,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

const saved = (plan: ImportPlan) =>
  applyImportEdits(plan, {}).entriesToSave.map((e) => ({
    amount: e.amount,
    currency: e.currency,
    direction: e.direction,
  }));

const bank = (amount: string) => ['Date,Description,Amount', `2026-03-01,Hotel,${amount}`];

describe('CSV import of a file that names no currency', () => {
  it('reads a bank amount in yen into a JPY Account', () => {
    const plan = planFor(bank('-30000'), [account('acc-jpy', jpy)]);
    expect(saved(plan)).toEqual([{ amount: 30000, currency: jpy, direction: 'outflow' }]);
  });

  it('reads 12.500 into a KWD Account', () => {
    const plan = planFor(bank('12.500'), [account('acc-kwd', kwd)]);
    expect(saved(plan)).toEqual([{ amount: 12500, currency: kwd, direction: 'inflow' }]);
  });

  it('reads 12.50 into a KWD Account', () => {
    const plan = planFor(bank('12.50'), [account('acc-kwd', kwd)]);
    expect(saved(plan)).toEqual([{ amount: 12500, currency: kwd, direction: 'inflow' }]);
  });

  it('reads the amount again each time the Account changes in Import Check', () => {
    const plan = planFor(bank('-30000'), [account('acc-usd', usd), account('acc-jpy', jpy, false)]);
    expect(saved(plan)).toEqual([{ amount: 3000000, currency: usd, direction: 'outflow' }]);

    const key = plan.accountMappings[0]?.key ?? '';
    const toJpy = applyImportEdits(plan, {
      accountMappings: { [key]: mustOk(parseAccountId('acc-jpy')) },
    });
    expect(saved(toJpy)).toEqual([{ amount: 30000, currency: jpy, direction: 'outflow' }]);

    const backToUsd = applyImportEdits(toJpy, {
      accountMappings: { [key]: mustOk(parseAccountId('acc-usd')) },
    });
    expect(saved(backToUsd)).toEqual([{ amount: 3000000, currency: usd, direction: 'outflow' }]);
  });

  it('reads split Debit and Credit columns into a JPY Account', () => {
    const plan = planFor(
      ['Date,Description,Debit,Credit', '2026-03-01,Hotel,30000,'],
      [account('acc-jpy', jpy)],
    );
    expect(saved(plan)).toEqual([{ amount: 30000, currency: jpy, direction: 'outflow' }]);
  });

  it('reads the amount in the main currency when a new Account is made', () => {
    const plan = planFor(bank('-30000'), [], jpy);
    expect(plan.accountsToCreate.map((a) => a.currency)).toEqual([jpy]);
    expect(saved(plan)).toEqual([{ amount: 30000, currency: jpy, direction: 'outflow' }]);
  });

  it('reads a v1 row with a blank currency cell, and its tax, into a JPY Account', () => {
    const plan = planFor(
      [
        'account,amount,currency,date,kind,tax_rate,tax_amount',
        'Cash,-11300,,2026-03-01,standard,13,1300',
      ],
      [account('acc-jpy', jpy)],
    );
    expect(saved(plan)).toEqual([{ amount: 11300, currency: jpy, direction: 'outflow' }]);
    expect(plan.entriesToSave.map((e) => e.taxAmount)).toEqual([1300]);
  });

  it('reads a pre-v1 row with a blank currency and no hst_amount into a JPY Account', () => {
    const plan = planFor(
      ['account,amount,currency,date,hst_rate', 'Cash,-11300,,2026-03-01,13'],
      [account('acc-jpy', jpy)],
    );
    expect(saved(plan)).toEqual([{ amount: 11300, currency: jpy, direction: 'outflow' }]);
    expect(plan.entriesToSave.map((e) => e.taxAmount)).toEqual([1300]);
  });

  it('reads 12.50 into a USD Account', () => {
    const plan = planFor(bank('12.50'), [account('acc-usd', usd)]);
    expect(saved(plan)).toEqual([{ amount: 1250, currency: usd, direction: 'inflow' }]);
  });

  it('skips a row with decimals that a JPY Account cannot hold', () => {
    const plan = applyImportEdits(planFor(bank('10.50'), [account('acc-jpy', jpy)]), {});
    expect(plan.entriesToSave.map((e) => ({ amount: e.amount, currency: e.currency }))).toEqual([]);
    expect(plan.skippedRows).toEqual([expect.stringMatching(/^Row \d+: /)]);
  });

  it('drops a pre-v1 cad_value when the Account of a blank-currency row is CAD', () => {
    const lines = ['account,amount,currency,date,hst_rate,cad_value', 'Cash,-100,,2026-03-01,,100'];
    const equivalent = (currency: CurrencyCode) =>
      planFor(lines, [account('acc', currency)]).entriesToSave.map((e) => [
        e.equivalentAmount,
        e.equivalentCurrency,
      ]);
    expect(equivalent(cad)).toEqual([[null, null]]);
    expect(equivalent(usd)).toEqual([[10000, cad]]);
  });

  it('lets the Account decide a bare $ in a v1 row with a blank currency', () => {
    const lines = ['account,amount,currency,date,kind', 'Cash,-$4.50,,2026-03-01,standard'];
    expect(saved(planFor(lines, [account('acc-cad', cad)]))).toEqual([
      { amount: 450, currency: cad, direction: 'outflow' },
    ]);

    const inEur = planFor(lines, [account('acc-eur', eur)]);
    expect(inEur.entriesToSave).toEqual([]);
    expect(inEur.skippedRows).toEqual([
      expect.stringMatching(
        /^Row \d+: Unclear currency in amount: -\$4\.50\. Write its code, such as USD\.$/,
      ),
    ]);
  });

  it('reads a bank file that mixes rows with and without a currency into a JPY Account', () => {
    const plan = planFor(
      ['Date,Description,Amount,Currency', '2026-03-01,Hotel,-30000,', '2026-03-02,Taxi,-2000,JPY'],
      [account('acc-jpy', jpy)],
    );
    expect(saved(plan)).toEqual([
      { amount: 30000, currency: jpy, direction: 'outflow' },
      { amount: 2000, currency: jpy, direction: 'outflow' },
    ]);
  });

  it('keeps two v1 halves with blank currencies one Transfer in two JPY Accounts', () => {
    const plan = planFor(
      [
        'account,amount,currency,date,kind,direction,pair_id',
        'Cash,-30000,,2026-03-01,transfer,outflow,p1',
        'Bank,30000,,2026-03-01,transfer,inflow,p1',
      ],
      [account('acc-cash', jpy), { ...account('acc-bank', jpy, false), name: 'Bank' }],
    );
    expect(saved(plan)).toEqual([
      { amount: 30000, currency: jpy, direction: 'outflow' },
      { amount: 30000, currency: jpy, direction: 'inflow' },
    ]);
    const groups = plan.entriesToSave.map((e) => e.transferGroup);
    expect(groups[0]).not.toBeNull();
    expect(groups[1]).toBe(groups[0]);
    expect(plan.counts.oneSidedTransfers).toBe(0);
  });

  // The kept first half of a mismatched group stands alone, as a group of one does.
  const lone = 'Cash,10.50,,2026-03-01,transfer,inflow,p1';
  const second = 'Cash,10.50,,2026-03-02,transfer,inflow,p1';
  it.each([
    { name: 'a blank currency', rows: [lone], skippedInUsd: 0 },
    { name: 'a named currency', rows: [lone.replace(',,', ',USD,')], skippedInUsd: 0 },
    { name: 'the first half of a mismatched group', rows: [lone, second], skippedInUsd: 1 },
  ])('counts a lone Transfer half only while it is saved: $name', ({ rows, skippedInUsd }) => {
    const plan = planFor(
      ['account,amount,currency,date,kind,direction,pair_id', ...rows],
      [account('acc-usd', usd), account('acc-jpy', jpy, false)],
    );
    const counts = (id: string) =>
      applyImportEdits(plan, {
        accountMappings: { [plan.accountMappings[0]?.key ?? '']: mustOk(parseAccountId(id)) },
      }).counts;
    const inUsd = { entriesToSave: 1, oneSidedTransfers: 1, rowsSkipped: skippedInUsd };
    expect(counts('acc-usd')).toMatchObject(inUsd);
    expect(counts('acc-jpy')).toMatchObject({
      entriesToSave: 0,
      oneSidedTransfers: 0,
      rowsSkipped: rows.length,
    });
    expect(counts('acc-usd')).toMatchObject(inUsd);
  });
});
