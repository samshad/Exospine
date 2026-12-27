import { type AccountId, type Book, type BookId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { initialNewForm } from '../model/entry-form';
import { transferSavedText } from '../model/entry-saved-text';
import {
  afterSaveTransferAndAddAnother,
  entryCarryFromTransfer,
  toTransfer,
  transferCarryFromEntry,
  transferProblemField,
} from '../model/transfer-form';

import { acc, ctx, day, form, must } from './transfer-form-fixtures';

describe('toTransfer', () => {
  it('builds both halves in the From Account’s currency', () => {
    const [out, into] = must(toTransfer(form({ title: ' Top up ', note: ' n ' }), ctx));
    expect([out.accountId, out.amount, out.direction, out.title, out.note]).toEqual([
      'a',
      1250,
      'outflow',
      'Top up',
      'n',
    ]);
    expect([into.accountId, into.direction, into.transferGroup]).toEqual(['b', 'inflow', 'grp']);
  });

  it('asks for an amount above zero', () => {
    for (const amountText of ['', '0']) {
      const result = toTransfer(form({ amountText }), ctx);
      expect(result.ok ? null : result.error).toEqual({ amount: 'Enter an amount above zero' });
    }
  });

  it('gives a plain message for too many decimals', () => {
    const result = toTransfer(form({ amountText: '1.234' }), ctx);
    expect(result.ok ? null : result.error.amount).toBe('USD amounts can have at most 2 decimals');
  });

  it('puts each Account problem under its own field', () => {
    const noFrom = toTransfer(form({ fromId: null }), ctx);
    expect(noFrom.ok ? null : noFrom.error).toEqual({ account: 'Choose an account' });
    const noTo = toTransfer(form({ toId: null }), ctx);
    expect(noTo.ok ? null : noTo.error).toEqual({
      toAccount: 'Choose an account to move the money to',
    });
    const same = toTransfer(form({ toId: 'a' as AccountId }), ctx);
    expect(same.ok ? null : same.error.toAccount).toBe('Choose an account to move the money to');
    const closed = toTransfer(form({ toId: 'c' as AccountId }), ctx);
    expect(closed.ok ? null : closed.error.toAccount).toBe(
      'Choose an account to move the money to',
    );
  });
});

describe('transferProblemField', () => {
  it('has no field text for a title or note that is too long', () => {
    expect(transferProblemField('title-too-long')).toBeNull();
    expect(transferProblemField('note-too-long')).toBeNull();
    expect(transferProblemField('currency-mismatch')?.field).toBe('toAccount');
  });
});

describe('afterSaveTransferAndAddAnother', () => {
  it('keeps From, To and the date; clears amount, time, title and note', () => {
    const next = afterSaveTransferAndAddAnother(
      form({ timeOfDay: 60, title: 't', note: 'n', occurredOn: day }),
    );
    expect(next).toEqual({
      fromId: 'a',
      toId: 'b',
      occurredOn: day,
      amountText: '',
      timeOfDay: null,
      title: '',
      note: '',
      fromBookId: null,
      toBookId: null,
    });
  });
});

describe('carrying fields between the Entry and Transfer forms', () => {
  it('takes the Account as From', () => {
    const entry = {
      ...initialNewForm({
        today: day,
        defaultAccountId: 'a' as AccountId,
        bookId: 'home' as BookId,
      }),
      amountText: '9',
      title: 'Lunch',
    };
    expect(transferCarryFromEntry(entry, '')).toMatchObject({
      fromId: 'a',
      amountText: '9',
      title: 'Lunch',
      occurredOn: day,
    });
  });

  it('takes From as the Account and the Account’s new-Entry Book', () => {
    const work = {
      id: 'work' as BookId,
      name: 'Work',
      kind: 'business',
      isArchived: false,
    } as Book;
    const carry = entryCarryFromTransfer(form({ title: 'x' }), 'income', {
      accounts: [acc('a', { defaultBookId: work.id })],
      books: [work],
      viewedBook: undefined,
    });
    expect(carry).toMatchObject({ mode: 'income', accountId: 'a', title: 'x', bookId: 'work' });
  });
});

describe('transferSavedText', () => {
  const books = [
    { id: 'home', name: 'Home' },
    { id: 'shop', name: 'Shop' },
    { id: 'lab', name: 'Lab' },
  ] as unknown as Book[];
  it('says "Saved." when either half is in the viewed Book scope', () => {
    const scope = { kind: 'one', bookId: 'lab' as BookId } as const;
    expect(transferSavedText('shop' as BookId, 'lab' as BookId, scope, books)).toBe('Saved.');
    expect(transferSavedText('lab' as BookId, 'shop' as BookId, scope, books)).toBe('Saved.');
  });
  it('names the From half’s Book when neither is in scope', () => {
    const scope = { kind: 'one', bookId: 'home' as BookId } as const;
    expect(transferSavedText('shop' as BookId, 'lab' as BookId, scope, books)).toBe(
      'Saved in Shop',
    );
  });
});
