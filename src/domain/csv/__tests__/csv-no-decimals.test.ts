import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID } from '../../books/book';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode, type CurrencyCode } from '../../money/currency-code';
import { buildCurrencyRegistry, type CurrencyRegistry } from '../../money/currency-registry';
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
const clp = mustOk(parseCurrencyCode('CLP'));
const kwd = mustOk(parseCurrencyCode('KWD'));
const pts = mustOk(parseCurrencyCode('PTS'));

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

interface PlanOptions {
  readonly decimalComma?: boolean;
  readonly registry?: CurrencyRegistry;
}

function planFor(
  lines: readonly string[],
  accounts: readonly Account[],
  options: PlanOptions = {},
): ImportPlan {
  const table = mustOk(parseCsvText(lines.join('\n')));
  const { format, bankMap } = detectCsvFormat(table);
  const { decimalComma, registry } = options;
  let seq = 0;
  return buildImportPlan({
    table,
    format,
    ...(format === 'bank'
      ? { bankMap: { ...bankMap, ...(decimalComma === undefined ? {} : { decimalComma }) } }
      : {}),
    ...(registry ? { registry } : {}),
    existingBooks: [],
    existingAccounts: accounts,
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

const bank = (...amounts: string[]) => [
  'Date,Description,Amount',
  ...amounts.map((amount, at) => `2026-03-01,Row ${String(at)},"${amount}"`),
];

/** What one bank amount gives in an Account of the given currency. */
function read(text: string, currency: CurrencyCode, options: PlanOptions = {}) {
  const plan = applyImportEdits(planFor(bank(text), [account('acc', currency)], options), {});
  const entry = plan.entriesToSave[0];
  if (entry) return { amount: entry.amount, direction: entry.direction };
  return plan.skippedRows[0]?.replace(/^Row \d+: /, '') ?? 'nothing';
}

const inflow = (amount: number) => ({ amount, direction: 'inflow' });
const outflow = (amount: number) => ({ amount, direction: 'outflow' });

describe('CSV bank amounts in a currency without decimals', () => {
  describe.each([
    { name: 'JPY, decimal comma off', currency: jpy, decimalComma: false },
    { name: 'JPY, decimal comma on', currency: jpy, decimalComma: true },
    { name: 'CLP, decimal comma off', currency: clp, decimalComma: false },
    { name: 'CLP, decimal comma on', currency: clp, decimalComma: true },
  ])('$name', ({ currency, decimalComma }) => {
    it.each([
      ['30.000', 30000],
      ['30,000', 30000],
      ['30.001', 30001],
      ['30,001', 30001],
      ['1.234.567', 1234567],
      ['1,234,567', 1234567],
      ['30000.00', 30000],
      ['30000.0', 30000],
      ['30000,00', 30000],
      ['30.000,00', 30000],
      ['30,000.00', 30000],
    ])('reads %s', (text, amount) => {
      expect(read(text, currency, { decimalComma })).toEqual(inflow(amount));
    });

    it.each(['0.00', '0,00'])('reads %s as zero', (text) => {
      expect(read(text, currency, { decimalComma })).toMatchObject({ amount: 0 });
    });

    it.each(['10.50', '0.500', '30.0000', '1234.567', '30.00.0', '30.000.00', '0.234.567'])(
      'refuses %s',
      (text) => {
        expect(read(text, currency, { decimalComma })).toBe('Unable to parse amount');
      },
    );
  });

  it('refuses 0.234.567 from a bank file with decimals, and reads it in an Exospine one', () => {
    expect(read('0.234.567', usd)).toBe('Unable to parse amount');
    const lines = ['account,amount,currency,date,kind', 'Cash,0.234.567,,2026-03-01,standard'];
    const plan = applyImportEdits(planFor(lines, [account('acc', jpy)]), {});
    expect(plan.entriesToSave.map((e) => e.amount)).toEqual([234567]);
  });

  it.each(['-30.000', '(30.000)'])('keeps the sign of %s', (text) => {
    expect(read(text, jpy)).toEqual(outflow(30000));
    expect(read(text, clp)).toEqual(outflow(30000));
  });

  it('reads $ 30.000 into a CLP Account', () => {
    expect(read('$ 30.000', clp)).toEqual(inflow(30000));
    expect(read('-$ 30.000', clp)).toEqual(outflow(30000));
  });

  it('leaves a currency with decimals as it was', () => {
    expect(read('30.000', usd)).toBe('Unable to parse amount');
    expect(read('30.000', kwd)).toEqual(inflow(30000));
    expect(read('30,000', usd)).toEqual(inflow(3000000));
  });

  it('reads each row on its own, in any order', () => {
    const run = (amounts: readonly string[]) => {
      const plan = applyImportEdits(planFor(bank(...amounts), [account('acc', clp)]), {});
      return {
        amounts: plan.entriesToSave.map((e) => e.amount).sort(),
        skipped: plan.skippedRows.length,
      };
    };
    const expected = { amounts: [30000, 30001], skipped: 1 };
    expect(run(['30.000', '30.001', '10.50'])).toEqual(expected);
    expect(run(['10.50', '30.001', '30.000'])).toEqual(expected);
  });

  it('reads Debit and Credit columns that write 0.00 in the empty one', () => {
    const lines = [
      'Date,Description,Debit,Credit',
      '2026-03-01,Hotel,30.000,0.00',
      '2026-03-02,Refund,0.00,2000.00',
    ];
    const plan = applyImportEdits(planFor(lines, [account('acc', jpy)]), {});
    expect(plan.skippedRows).toEqual([]);
    expect(plan.entriesToSave.map((e) => [e.amount, e.direction])).toEqual([
      [30000, 'outflow'],
      [2000, 'inflow'],
    ]);
  });

  it('reads the tax and the Equivalent of a mapped file by the same rule', () => {
    const lines = [
      'Date,Amount,tax_rate,tax_amount,equivalent_amount,equivalent_currency',
      '2026-03-01,33.000,10,3.000,30000.00,CLP',
    ];
    const plan = applyImportEdits(planFor(lines, [account('acc', jpy)]), {});
    expect(plan.skippedRows).toEqual([]);
    expect(plan.entriesToSave).toMatchObject([
      { amount: 33000, taxAmount: 3000, equivalentAmount: 30000, equivalentCurrency: clp },
    ]);
  });

  it('keeps the limit of one trillion after the grouping is read', () => {
    expect(read('1.000.000.000.000,00', jpy)).toEqual(inflow(1_000_000_000_000));
    expect(read('1.000.000.000.001', jpy)).toBe('Amount is too large');
    expect(read('JPY 1.000.000.000.001', jpy)).toBe('Amount is too large');
  });

  it('reads 30.000 again when the Account changes from USD to JPY', () => {
    const plan = planFor(bank('30.000'), [account('acc-usd', usd), account('acc-jpy', jpy, false)]);
    expect(applyImportEdits(plan, {}).entriesToSave).toEqual([]);
    const key = plan.accountMappings[0]?.key ?? '';
    const toJpy = applyImportEdits(plan, {
      accountMappings: { [key]: mustOk(parseAccountId('acc-jpy')) },
    });
    expect(toJpy.entriesToSave.map((e) => [e.amount, e.currency])).toEqual([[30000, jpy]]);
  });

  it('reads a Custom Currency without decimals', () => {
    const registry = mustOk(
      buildCurrencyRegistry([{ code: 'PTS', name: 'Points', symbol: '', exponent: 0 }]),
    );
    expect(read('30.000', pts, { registry })).toEqual(inflow(30000));
    expect(read('30000.00', pts, { registry })).toEqual(inflow(30000));
  });

  it('reads an amount whose currency the file names', () => {
    const lines = ['Date,Description,Amount,Currency', '2026-03-01,Hotel,30000.00,JPY'];
    const plan = applyImportEdits(planFor(lines, [account('acc', jpy)]), {});
    expect(plan.entriesToSave.map((e) => e.amount)).toEqual([30000]);
  });

  describe.each([
    { name: 'v1', header: 'account,amount,currency,date,kind', tail: ',standard' },
    { name: 'pre-v1', header: 'account,amount,currency,date,hst_rate', tail: ',' },
  ])('an Exospine $name file', ({ header, tail }) => {
    it.each(['30.000', '30000.00'])('still skips %s in JPY', (text) => {
      for (const currency of ['', 'JPY']) {
        const lines = [header, `Cash,${text},${currency},2026-03-01${tail}`];
        const plan = applyImportEdits(planFor(lines, [account('acc', jpy)]), {});
        expect(plan.entriesToSave).toEqual([]);
        expect(plan.skippedRows).toHaveLength(1);
      }
    });
  });
});
