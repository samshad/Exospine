import { describe, expect, it } from 'vitest';

import {
  filedBanner,
  filedQuestion,
  kindSwitchRefusal,
  type FiledVerb,
  type TaxFiling,
  type TaxFilingId,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { bookId } from '../../budgets/__tests__/budget-fixtures';
import { book } from '../../recently-deleted/__tests__/fixtures';
import { filing } from './tax-filing-fixture';

const books = [
  book('studio', { name: 'Design Studio', sortOrder: 1 }),
  book('consulting', { name: 'Consulting', sortOrder: 2 }),
];
const studio = bookId('studio');
const consulting = bookId('consulting');

const filedOn = day('2027-01-15');
const q1 = filing('q1', '2026-01-01', '2026-03-31', { filedOn });
const q2 = filing('q2', '2026-04-01', '2026-06-30', { filedOn });
const q3 = filing('q3', '2026-07-01', '2026-09-30', { filedOn });
const q4 = filing('q4', '2026-10-01', '2026-12-31', { filedOn });
const jan = filing('jan', '2026-01-01', '2026-01-31', { filedOn });
const full = filing('full', '2026-01-01', '2026-12-31', { filedOn });
const q3Studio = filing('q3Studio', '2026-07-01', '2026-09-30', { filedOn, bookId: studio });
const q3Consulting = filing('q3Consulting', '2026-07-01', '2026-09-30', {
  filedOn,
  bookId: consulting,
});

const ask = (verb: FiledVerb, filings: readonly TaxFiling[], entries = 1, total = entries) =>
  filedQuestion(verb, { entries, filings }, { total, books });

const FILED = 'which you already filed.';

describe('filedBanner', () => {
  it('names the period and says Saving may change a filed return', () => {
    expect(filedBanner([q1], books)).toBe(
      'This date falls in a filed period (Q1 2026). Saving may change a filed return.',
    );
  });

  it('names all of them, oldest first', () => {
    expect(filedBanner([q4, q3, full, q2, jan], books)).toBe(
      'This date falls in a filed period (Jan 2026, 2026, Q2 2026, Q3 2026, Q4 2026). Saving may change a filed return.',
    );
  });
});

describe('filedQuestion: one Entry', () => {
  it('asks the editor question', () => {
    expect(ask('save', [q1])).toEqual({
      title: 'Change a filed return?',
      text: `This entry is dated inside Q1 2026, ${FILED} Saving changes that return.`,
      cancel: 'Go back',
      confirm: 'Save anyway',
    });
  });

  it.each<[FiledVerb, string, string]>([
    ['delete', 'Deleting it', 'Delete anyway'],
    ['copy', 'Copying it', 'Copy anyway'],
    ['mark-paid', 'Marking it paid', 'Mark paid anyway'],
    ['receive', 'Receiving it', 'Receive anyway'],
    ['import', 'Importing it', 'Import anyway'],
  ])('uses the words of %s', (verb, doing, confirm) => {
    expect(ask(verb, [q1])).toEqual({
      title: 'Change a filed return?',
      text: `This entry is dated inside Q1 2026, ${FILED} ${doing} changes that return.`,
      cancel: 'Go back',
      confirm,
    });
  });

  it('asks before a restore', () => {
    expect(ask('restore', [q1])).toEqual({
      title: 'Restore into a filed tax period?',
      text: `This entry is dated inside Q1 2026, ${FILED} Restoring it changes that return.`,
      cancel: 'Cancel',
      confirm: 'Restore anyway',
    });
  });

  it('says "those returns" and names them oldest first', () => {
    expect(ask('save', [full, jan]).text).toBe(
      `This entry is dated inside Jan 2026, 2026, ${FILED} Saving changes those returns.`,
    );
  });

  it('names all of more than three', () => {
    expect(ask('delete', [q1, q2, q3, q4]).text).toBe(
      `This entry is dated inside Q1 2026, Q2 2026, Q3 2026, Q4 2026, ${FILED} Deleting it changes those returns.`,
    );
  });
});

describe('filedQuestion: several Entries', () => {
  it.each<[FiledVerb, string]>([
    ['delete', 'Deleting them'],
    ['save', 'Saving them'],
    ['copy', 'Copying them'],
    ['mark-paid', 'Marking them paid'],
    ['receive', 'Receiving them'],
    ['import', 'Importing them'],
  ])('uses the words of %s', (verb, doing) => {
    expect(ask(verb, [q1], 3).text).toBe(
      `3 entries are dated inside Q1 2026, ${FILED} ${doing} changes that return.`,
    );
  });

  it.each<[FiledVerb, string]>([
    ['delete', 'Deleting it'],
    ['save', 'Saving it'],
  ])('counts one covered Entry out of several picked (%s)', (verb, doing) => {
    expect(ask(verb, [q1], 1, 5).text).toBe(
      `1 entry is dated inside Q1 2026, ${FILED} ${doing} changes that return.`,
    );
  });

  it('words "Restore all"', () => {
    expect(ask('restore', [q1], 3, 4)).toMatchObject({
      title: 'Restore into a filed tax period?',
      text: `3 of these entries are dated inside Q1 2026, ${FILED} Restoring them changes that return.`,
    });
    expect(ask('restore', [q1], 1, 4).text).toBe(
      `1 of these entries is dated inside Q1 2026, ${FILED} Restoring it changes that return.`,
    );
  });

  it('names three periods and then "+N more"', () => {
    expect(ask('delete', [q4, q3, q2, q1], 2).text).toBe(
      `2 entries are dated inside Q1 2026, Q2 2026, Q3 2026, +1 more, ${FILED} Deleting them changes those returns.`,
    );
  });
});

describe('filing names', () => {
  it('writes the same name once, as one return', () => {
    expect(ask('delete', [q1, { ...q1, id: 'twin' as TaxFilingId }]).text).toBe(
      `This entry is dated inside Q1 2026, ${FILED} Deleting it changes that return.`,
    );
  });

  it('carries the Book when one period is filed for different Books', () => {
    expect(filedBanner([q3Consulting, q3Studio, q1], books)).toContain(
      '(Q1 2026, Q3 2026 · Design Studio, Q3 2026 · Consulting)',
    );
  });

  it('gives a filing for all Books no Book part', () => {
    expect(filedBanner([q3Studio, q3], books)).toContain('(Q3 2026, Q3 2026 · Design Studio)');
  });

  it('leaves the Book out when the period is filed for one Book only', () => {
    expect(filedBanner([q3Studio, q1], books)).toContain('(Q1 2026, Q3 2026)');
  });
});

describe('kindSwitchRefusal', () => {
  const refusal = (entries: number, filings: readonly TaxFiling[], taxOn = true) =>
    kindSwitchRefusal('Consulting', 'expense', { entries, filings }, { books, taxOn });

  it('refuses with several Entries in several periods', () => {
    expect(refusal(12, [q2, q1])).toEqual({
      title: 'Can\'t switch "Consulting" to Expense',
      text: '12 entries in this category are in periods you already filed: Q1 2026, Q2 2026. Switching would change those returns. Make a new category for new entries, or unmark those filings first.',
      cancel: 'OK',
    });
  });

  it('refuses with one Entry in one period', () => {
    expect(refusal(1, [q1]).text).toBe(
      '1 entry in this category is in a period you already filed: Q1 2026. Switching would change that return. Make a new category for new entries, or unmark that filing first.',
    );
  });

  it('follows the periods, not the Entries, for one Entry in several periods', () => {
    expect(refusal(1, [jan, full]).text).toBe(
      '1 entry in this category is in periods you already filed: Jan 2026, 2026. Switching would change those returns. Make a new category for new entries, or unmark those filings first.',
    );
  });

  it('follows the periods, not the Entries, for several Entries in one period', () => {
    expect(refusal(12, [q1]).text).toBe(
      '12 entries in this category are in a period you already filed: Q1 2026. Switching would change that return. Make a new category for new entries, or unmark that filing first.',
    );
  });

  it('names the Income side', () => {
    const touch = { entries: 1, filings: [q1] };
    expect(kindSwitchRefusal('Fees', 'income', touch, { books, taxOn: true }).title).toBe(
      'Can\'t switch "Fees" to Income',
    );
  });

  it('names three periods and then "+N more"', () => {
    expect(refusal(2, [jan, q2, q3, q4, full]).text).toContain(
      'filed: Jan 2026, 2026, Q2 2026, +2 more. Switching would change those returns.',
    );
    expect(refusal(2, [q1, q2, q3]).text).toContain('filed: Q1 2026, Q2 2026, Q3 2026. ');
  });

  it('says how to find the filings while Tax is off', () => {
    expect(refusal(2, [q1], false).text).toMatch(
      /unmark that filing first\. Turn on Tax to see it\.$/,
    );
    expect(refusal(1, [q1, q2], false).text).toMatch(
      /unmark those filings first\. Turn on Tax to see them\.$/,
    );
  });
});
