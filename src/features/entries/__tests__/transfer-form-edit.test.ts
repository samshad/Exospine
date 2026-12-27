import {
  type AccountId,
  type Book,
  type BookId,
  type Entry,
  minorUnits,
  newTransfer,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { formFromTransfer, toTransfer } from '../model/transfer-form';
import { acc, ctx, day, must, usd, USD } from './transfer-form-fixtures';

describe('editing a saved Transfer', () => {
  const work = { id: 'work' as BookId, name: 'Work', kind: 'business', isArchived: false } as Book;
  const saved = must(
    newTransfer({
      id: ctx.id,
      pairId: ctx.pairId,
      group: 'grp',
      from: acc('a'),
      to: acc('b'),
      amount: { amount: must(minorUnits(1250)), currency: USD },
      occurredOn: day,
      timeOfDay: null,
      title: 'Old',
      note: '',
      books: [],
      viewedBook: undefined,
      now: utcMillis(500),
    }),
  );
  const editCtx = { ...ctx, accounts: [...ctx.accounts, acc('d')], books: [work], halves: saved };

  it('fills the form from the halves with no Book picked', () => {
    expect(formFromTransfer(saved[1], saved[0], usd)).toMatchObject({
      fromId: 'a',
      toId: 'b',
      amountText: '12.50',
      title: 'Old',
      fromBookId: null,
      toBookId: null,
    });
  });

  it('updates both halves in place, keeping ids, group and created time', () => {
    const edited = must(
      toTransfer(
        { ...formFromTransfer(saved[0], saved[1], usd), amountText: '3', title: 'New' },
        editCtx,
      ),
    );
    expect(edited.map((e) => [e.id, e.amount, e.title, e.transferGroup, e.createdAt])).toEqual([
      ['out', 300, 'New', 'grp', 500],
      ['in', 300, 'New', 'grp', 500],
    ]);
  });

  it('keeps the stored Book of an unmoved half and picks the new Account Book for a moved one', () => {
    const moved = { ...acc('d'), defaultBookId: work.id };
    const kept = { ...saved[0], bookId: work.id };
    const edited = must(
      toTransfer(formFromTransfer(kept, saved[1], usd), {
        ...editCtx,
        accounts: [acc('a'), acc('b'), moved],
        halves: [kept, saved[1]],
      }),
    );
    expect(edited[0].bookId).toBe(work.id);
    const toMoved = must(
      toTransfer(
        { ...formFromTransfer(saved[0], saved[1], usd), toId: 'd' as AccountId },
        { ...editCtx, accounts: [acc('a'), acc('b'), moved] },
      ),
    );
    expect(toMoved[1].bookId).toBe(work.id);
  });

  it('uses a Book picked by hand for each half', () => {
    const edited = must(
      toTransfer(
        {
          ...formFromTransfer(saved[0], saved[1], usd),
          fromBookId: work.id,
          toBookId: 'home' as BookId,
        },
        editCtx,
      ),
    );
    expect(edited.map((e: Entry) => e.bookId)).toEqual(['work', 'home']);
  });

  it('puts the only half of a Transfer with a missing pair on its own side', () => {
    expect(formFromTransfer(saved[1], null, usd)).toMatchObject({ fromId: null, toId: 'b' });
  });

  it('hydrates and saves transfer amounts using active NumberMarks', () => {
    const euroMarks = { decimal: ',', thousands: '.' };
    const hydrated = formFromTransfer(saved[0], saved[1], usd, euroMarks);
    expect(hydrated.amountText).toBe('12,50');

    const edited = must(
      toTransfer({ ...hydrated, amountText: '25,00' }, { ...editCtx, marks: euroMarks }),
    );
    expect(edited[0].amount).toBe(2500);
    expect(edited[1].amount).toBe(2500);
  });
});
