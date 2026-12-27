import { type CategoryId, type CivilDate, HOME_BOOK_ID, type MinorUnits } from '@/domain';
import { DeclinedWriteError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { BAKERY, byHand, financedLoan, fromRate, openSaveApp } from './store-financed-save-setup';

const Q1 = { periodStart: '2026-01-01' as CivilDate, periodEnd: '2026-03-31' as CivilDate };
const Q2 = { periodStart: '2026-04-01' as CivilDate, periodEnd: '2026-06-30' as CivilDate };
const DECLINED = DeclinedWriteError;
const IN_Q2 = '2026-04-10' as CivilDate;

/** An app with a filed return for each given period and Book (null: every Business Book). */
async function open(...filings: ReturnType<typeof testTaxFiling>[]) {
  return openSaveApp(filings.map(taxFilingStatement));
}
const q1 = testTaxFiling('q1', Q1);
const q2 = testTaxFiling('q2', Q2);

/** Creates the Loan first, then files the returns: what the edits below ask about. */
async function taxed(...filings: ReturnType<typeof testTaxFiling>[]) {
  const app = await openSaveApp();
  await app.create(financedLoan(), fromRate());
  await app.write(filings.map(taxFilingStatement));
  return app;
}

/** How many questions were asked. */
const asked = (app: Awaited<ReturnType<typeof open>>) => app.ask.mock.calls.length;

describe('"Change a filed return?" for a store-financed Loan (#710)', () => {
  it('asks before a new Loan with tax in a filed period', async () => {
    const app = await open(q1);
    await app.create(financedLoan(), fromRate());
    expect(asked(app)).toBe(1);
  });

  it('asks nothing for a new Loan without tax, or outside the filed period', async () => {
    const app = await open(q1);
    await app.create(financedLoan());
    await app.create(financedLoan({ id: 'loan-2' as never }), fromRate(), IN_Q2);
    expect(asked(app)).toBe(0);
  });

  it('asks when the tax changes', async () => {
    const app = await taxed(q1);
    await app.save(financedLoan(), byHand(10000));
    expect(asked(app)).toBe(1);
  });

  it('asks when a new Principal works the tax out again', async () => {
    const app = await taxed(q1);
    await app.save(financedLoan({ principal: 230000 as MinorUnits }));
    expect(asked(app)).toBe(1);
  });

  it('asks when a tax is added to a saved Loan', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan());
    await app.write([taxFilingStatement(q1)]);
    await app.save(financedLoan(), byHand());
    expect(asked(app)).toBe(1);
  });

  it('asks when the date moves into a filed period', async () => {
    const app = await taxed(q2);
    await app.save(financedLoan(), undefined, IN_Q2);
    expect(asked(app)).toBe(1);
  });

  it('asks when the date moves out of a filed period', async () => {
    const app = await taxed(q1);
    await app.save(financedLoan(), undefined, IN_Q2);
    expect(asked(app)).toBe(1);
  });

  it.each([
    ['the Book it leaves', testTaxFiling('studio', { ...Q1, bookId: 'studio' as never })],
    ['the Book it goes to', testTaxFiling('bakery', { ...Q1, bookId: BAKERY })],
  ])('asks on a change of Book when only %s is filed', async (_, filing) => {
    const app = await taxed(filing);
    await app.save(financedLoan({ bookId: BAKERY }));
    expect(asked(app)).toBe(1);
  });

  it('asks when the tax goes, on a change to Home', async () => {
    const app = await taxed(q1);
    await app.save(
      financedLoan({ bookId: HOME_BOOK_ID, countedCategoryId: 'cat-groceries' as CategoryId }),
    );
    expect(asked(app)).toBe(1);
  });

  it('asks nothing for an edit of the name alone', async () => {
    const app = await taxed(q1);
    await app.save(financedLoan({ name: 'Till' }));
    expect(asked(app)).toBe(0);
  });

  it('asks nothing for a Loan without tax', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan());
    await app.write([taxFilingStatement(q1), taxFilingStatement(q2)]);
    await app.save(financedLoan({ principal: 230000 as MinorUnits }), undefined, IN_Q2);
    await app.save(financedLoan({ bookId: BAKERY }), undefined, IN_Q2);
    expect(asked(app)).toBe(0);
  });

  it('stores nothing of an edit after "Go back"', async () => {
    const app = await taxed(q1);
    app.ask.mockResolvedValue(false);
    const before = [await app.start(), await app.loanNow()];
    await expect(app.save(financedLoan({ name: 'Till' }), byHand(10000))).rejects.toThrow(DECLINED);
    expect([await app.start(), await app.loanNow()]).toEqual(before);
  });

  it('stores nothing of a new Loan after "Go back"', async () => {
    const app = await open(q1);
    app.ask.mockResolvedValue(false);
    await expect(app.create(financedLoan(), fromRate())).rejects.toThrow(DECLINED);
    await act(() => Promise.resolve());
    expect(await app.client.query('SELECT id FROM loans')).toEqual([]);
    expect(await app.client.query('SELECT id FROM entries')).toEqual([]);
  });
});
