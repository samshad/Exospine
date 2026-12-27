import { describe, expect, it } from 'vitest';
import {
  HOME_BOOK_ID,
  MAX_MINOR_UNITS,
  balanceCorrectionEntry,
  isCorrectionDateRefused,
  parseCurrencyCode,
  planBalanceCorrection,
  type Account,
  type AccountId,
  type BookId,
  type CivilDate,
  type EntryId,
  type MinorUnits,
  type UtcMillis,
} from '../..';

const usd = (() => {
  const c = parseCurrencyCode('USD');
  if (!c.ok) throw new Error('fixture');
  return c.value;
})();
const acct = (over: Partial<Account> = {}): Account => ({
  id: 'a' as AccountId,
  name: 'A',
  type: 'checking',
  last4: null,
  currency: usd,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
  ...over,
});
const today = '2026-05-10' as CivilDate;
const plan = (balanceOnDate: number, counted: number, over = {}) =>
  planBalanceCorrection({
    account: acct(),
    balanceOnDate,
    counted,
    date: today,
    today,
    ...over,
  });

describe('isCorrectionDateRefused', () => {
  const yesterday = '2026-05-09' as CivilDate;
  const tomorrow = '2026-05-11' as CivilDate;
  const stored = '2026-06-01' as CivilDate;

  it('refuses only a date after today for a new correction', () => {
    expect(isCorrectionDateRefused(yesterday, today, null)).toBe(false);
    expect(isCorrectionDateRefused(today, today, null)).toBe(false);
    expect(isCorrectionDateRefused(tomorrow, today, null)).toBe(true);
  });
  it('keeps the future date a saved row already has, and refuses any other', () => {
    expect(isCorrectionDateRefused(stored, today, stored)).toBe(false);
    expect(isCorrectionDateRefused(tomorrow, today, stored)).toBe(true);
    expect(isCorrectionDateRefused('2026-07-01' as CivilDate, today, stored)).toBe(true);
  });
  it('lets a row dated ahead move to today or earlier', () => {
    expect(isCorrectionDateRefused(today, today, stored)).toBe(false);
    expect(isCorrectionDateRefused(yesterday, today, stored)).toBe(false);
  });
});

describe('planBalanceCorrection', () => {
  it('inflow when higher, outflow when lower, matches when equal', () => {
    expect(plan(100, 250)).toEqual({
      ok: true,
      value: { kind: 'correction', direction: 'inflow', amount: 150 },
    });
    expect(plan(100, 40)).toEqual({
      ok: true,
      value: { kind: 'correction', direction: 'outflow', amount: 60 },
    });
    expect(plan(100, 100)).toEqual({ ok: true, value: { kind: 'matches' } });
  });
  it('handles negative counts (credit card)', () => {
    expect(plan(-100, -300)).toEqual({
      ok: true,
      value: { kind: 'correction', direction: 'outflow', amount: 200 },
    });
    expect(plan(0, -300)).toEqual({
      ok: true,
      value: { kind: 'correction', direction: 'outflow', amount: 300 },
    });
    expect(plan(0, 300)).toEqual({
      ok: true,
      value: { kind: 'correction', direction: 'inflow', amount: 300 },
    });
  });
  it('refuses a future date, a closed account and too-large values', () => {
    expect(plan(0, 1, { date: '2026-05-11' as CivilDate })).toEqual({
      ok: false,
      error: 'future-date',
    });
    expect(plan(0, 1, { account: acct({ isClosed: true }) })).toEqual({
      ok: false,
      error: 'account-closed',
    });
    expect(plan(0, MAX_MINOR_UNITS + 2)).toEqual({ ok: false, error: 'too-large' });
    expect(plan(0, -MAX_MINOR_UNITS - 2)).toEqual({ ok: false, error: 'too-large' });
    expect(plan(-MAX_MINOR_UNITS, MAX_MINOR_UNITS)).toEqual({ ok: false, error: 'too-large' });
  });
  it('measures a past date against that day, so later entries stay in effect', () => {
    const date = '2026-05-05' as CivilDate;
    // Balance at the end of 5 May: the 100 inflow of 1 May; the 30 outflow of 8 May comes later.
    const r = plan(100, 120, { date });
    expect(r).toEqual({ ok: true, value: { kind: 'correction', direction: 'inflow', amount: 20 } });
  });
  it('accepts the stored maximum', () => {
    expect(plan(0, MAX_MINOR_UNITS).ok).toBe(true);
  });
});

describe('balanceCorrectionEntry', () => {
  const make = (account: Account, title: string) =>
    balanceCorrectionEntry({
      id: 'e1' as EntryId,
      account,
      direction: 'inflow',
      amount: 5 as MinorUnits,
      occurredOn: today,
      title,
      now: 1 as UtcMillis,
    });
  it('is a posted correction with no category', () => {
    const entry = make(acct(), '');
    expect(entry).toMatchObject({
      kind: 'balance-correction',
      status: 'posted',
      categoryId: null,
      subcategoryId: null,
      timeOfDay: null,
      title: 'Balance correction',
      bookId: HOME_BOOK_ID,
      accountId: 'a',
      currency: usd,
    });
  });
  it('uses the Account Book and keeps a typed title', () => {
    const entry = make(acct({ defaultBookId: 'shop' as BookId }), '  Count  ');
    expect(entry.bookId).toBe('shop');
    expect(entry.title).toBe('Count');
  });
});
