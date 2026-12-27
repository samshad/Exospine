import { testBook, testEntry } from '@/db/testing';
import { testTaxFiling } from '@/db/testing/tax-filing-fixture';
import {
  type BookId,
  type Category,
  type CivilDate,
  type Entry,
  type EntryId,
  type EntryKind,
  nextOccurrence,
  utcMillis,
} from '@/domain';
import { describe, expect, it, vi } from 'vitest';

import { runSave } from '../../hooks/save-flow';
import { filedRowsOfSave, filedSectionQuestion } from '../filed-question';

const shop = testBook({ id: 'shop' as BookId, name: 'Shop' });
const groceries = { id: 'cat-groceries', kind: 'expense' } as Category;
const context = { filings: [testTaxFiling('q3')], books: [shop], categories: [groceries] };
const row = (over: Partial<Entry>): Entry =>
  testEntry({
    bookId: shop.id,
    categoryId: groceries.id,
    occurredOn: '2026-08-10' as CivilDate,
    kind: 'loan-payment' as EntryKind,
    direction: 'outflow',
    ...over,
  });
const asks = (before: Entry, over: Partial<Entry>) =>
  filedSectionQuestion(
    'save',
    filedRowsOfSave(before, { ...before, amount: 1 as Entry['amount'], ...over }, []),
    context,
  ) !== null;

describe('the editor filed-return question', () => {
  it('hands the guard the saved row, the built one and the next occurrence', () => {
    const stored = row({});
    const next = row({ status: 'scheduled' });
    expect(filedRowsOfSave(stored, stored, [next])).toEqual({
      before: [stored],
      after: [stored, next],
    });
    expect(filedRowsOfSave(null, stored, [])).toEqual({ before: [], after: [stored] });
  });

  // The control row asks, so the never-asks rows below have a filing that covers them.
  it('asks for a changed Covered Entry', () => {
    expect(asks(row({}), {})).toBe(true);
  });

  // No screen can show a question for a next occurrence: it is always waiting (ruling T10).
  // Red when `countsInReturnTotals` (domain) stops asking for Posted.
  it('asks nothing when only the next occurrence is dated in a filed period', () => {
    const stored = row({ occurredOn: '2026-06-10' as CivilDate });
    const next = nextOccurrence(stored, stored, {
      id: 'next' as EntryId,
      dueOn: '2026-08-10' as CivilDate,
      transferGroup: null,
      now: utcMillis(1),
    });
    const rows = filedRowsOfSave(stored, { ...stored, amount: 1 as Entry['amount'] }, [next]);
    expect(filedSectionQuestion('save', rows, context)).toBeNull();
  });

  // Loan money and Transfers cannot be seeded as cheaply in the editor. Each row is red when
  // `countsInReturnTotals` (domain) gives its kind a Side and counts it.
  it.each(['transfer', 'loan-principal', 'loan-forgiveness'])('asks nothing for %s', (kind) => {
    expect(asks(row({ kind: kind as EntryKind }), {})).toBe(false);
  });
});

// No Entry can get both the Move question (waiting rows only) and this one, so the order is driven here.
describe('the order of the two questions on Save', () => {
  /** A save with one section question; `answer` and `yes` are what the person picks in each. */
  function drive(answer: string | null, yes: boolean) {
    const calls: string[] = [];
    runSave(
      { locked: () => false, run: () => calls.push('write') } as never,
      { setErrors: () => undefined } as never,
      {
        ready: true,
        focusOrder: [],
        build: (patch: { title?: string }) => ({ ok: true, value: patch.title ?? 'before' }),
        sections: {
          list: [],
          validate: () => ({}),
          patch: (answers: { one: string }) => ({ title: answers.one }),
          questions: () => [{ id: 'one' }],
          ask: () => Promise.resolve(answer === null ? null : { one: answer }),
          askFiled: (_: string, __: unknown, after: string[]) => {
            calls.push(`ask ${after.join()}`);
            return Promise.resolve(yes);
          },
        },
        filed: (built: string) => ({ before: [], after: [built] }),
      } as never,
    );
    return calls;
  }
  const settled = () => new Promise((resolve) => setTimeout(resolve));

  it('asks after the section question, about the Entry as that answer saves it', async () => {
    const calls = drive('answered', true);
    await vi.waitFor(() => {
      expect(calls).toEqual(['ask answered', 'write']);
    });
  });

  it('writes nothing and asks no more when the section question is closed', async () => {
    const calls = drive(null, true);
    await settled();
    expect(calls).toEqual([]);
  });

  it('writes nothing on "Go back" to the filed-return question', async () => {
    const calls = drive('answered', false);
    await settled();
    expect(calls).toEqual(['ask answered']);
  });
});
