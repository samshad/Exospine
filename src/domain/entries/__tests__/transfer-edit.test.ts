import { describe, expect, it } from 'vitest';

import {
  editTransfer,
  HOME_BOOK_ID,
  minorUnits,
  newTransfer,
  parseEntryId,
  transferLock,
  type TransferInput,
  utcMillis,
} from '../..';
import { day, EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { acc, biz, from, input, must, to } from './transfer-fixtures';

describe('editTransfer', () => {
  const stored = must(newTransfer(input()));
  const edit = (over: Partial<TransferInput>) =>
    editTransfer(stored, input({ now: utcMillis(9_000), ...over }));

  it('keeps both ids, the group and the created time, and updates the shared fields', () => {
    const [out, into] = must(
      edit({
        amount: { amount: must(minorUnits(900)), currency: USD },
        title: 'Changed',
        note: '',
        occurredOn: day('2026-12-01'),
        timeOfDay: null,
        // the input ids and group are ignored
        id: must(parseEntryId('other')),
        pairId: must(parseEntryId('other-2')),
        group: 'other-group',
      }),
    );
    expect([out.id, into.id]).toEqual(['out-1', 'in-1']);
    expect(out).toMatchObject({
      transferGroup: 'group-1',
      createdAt: 7_000,
      updatedAt: 9_000,
      amount: 900,
      title: 'Changed',
      timeOfDay: null,
      direction: 'outflow',
    });
    expect(into).toMatchObject({
      transferGroup: 'group-1',
      createdAt: 7_000,
      amount: 900,
      occurredOn: '2026-12-01',
      direction: 'inflow',
    });
  });

  it('moves a half to another Account and gives it that Account’s new-Entry Book', () => {
    const work = biz('work');
    const wallet = acc('wallet', { defaultBookId: work.id });
    const [out, into] = must(edit({ to: wallet, books: [work] }));
    expect(into.accountId).toBe('wallet');
    expect(into.bookId).toBe(work.id);
    expect(out.bookId).toBe(HOME_BOOK_ID);
  });

  describe('a half that moves keeps a Book set by hand (02 §4.2.4)', () => {
    const work = biz('work');
    const shop = biz('shop');
    const wallet = acc('wallet', { defaultBookId: shop.id });
    const hand = (bookId: typeof work.id): readonly [(typeof stored)[0], (typeof stored)[1]] => [
      stored[0],
      { ...stored[1], bookId },
    ];

    it('keeps a Book that was not the old Account’s default', () => {
      const old = acc('savings', { defaultBookId: HOME_BOOK_ID });
      const [, into] = must(
        editTransfer(
          hand(work.id),
          input({ to: wallet, books: [work, shop], previousAccounts: [old] }),
        ),
      );
      expect(into.bookId).toBe(work.id);
    });

    it('follows the new Account when the Book was only the old Account’s default', () => {
      const old = acc('savings', { defaultBookId: work.id });
      const [, into] = must(
        editTransfer(
          hand(work.id),
          input({ to: wallet, books: [work, shop], previousAccounts: [old] }),
        ),
      );
      expect(into.bookId).toBe(shop.id);
    });

    it('follows the new Account when the old Account had no default Book and the new one does', () => {
      const old = acc('savings', { defaultBookId: null });
      const [, into] = must(
        editTransfer(
          hand(work.id),
          input({ to: wallet, books: [work, shop], previousAccounts: [old] }),
        ),
      );
      expect(into.bookId).toBe(shop.id);
    });
  });

  it('keeps the stored Book of a half whose Account did not change', () => {
    const work = biz('work');
    const withBook: readonly [(typeof stored)[0], (typeof stored)[1]] = [
      { ...stored[0], bookId: work.id },
      stored[1],
    ];
    const [out] = must(editTransfer(withBook, input({ books: [work] })));
    expect(out.bookId).toBe(work.id);
  });

  it('uses a Book chosen for a half over both rules', () => {
    const work = biz('work');
    const [out, into] = must(edit({ fromBookId: work.id, toBookId: HOME_BOOK_ID, books: [work] }));
    expect(out.bookId).toBe(work.id);
    expect(into.bookId).toBe(HOME_BOOK_ID);
  });

  it('refuses what a new Transfer refuses', () => {
    expect(edit({ to: from })).toEqual({ ok: false, error: ['same-account'] });
    expect(edit({ to: acc('euro', { currency: EUR }) })).toEqual({
      ok: false,
      error: ['currency-mismatch'],
    });
    expect(edit({ amount: { amount: must(minorUnits(0)), currency: USD } })).toEqual({
      ok: false,
      error: ['amount-not-positive'],
    });
  });
});

describe('transferLock', () => {
  const [out, into] = must(newTransfer(input()));
  it('is none when both halves sit on open Accounts', () => {
    expect(transferLock(out, into, [from, to])).toBe('none');
  });
  it('is missing-half when the other half is gone', () => {
    expect(transferLock(out, null, [from, to])).toBe('missing-half');
  });
  it('is closed-half when either half’s Account is closed', () => {
    expect(transferLock(out, into, [acc('chequing', { isClosed: true }), to])).toBe('closed-half');
    expect(transferLock(out, into, [from, acc('savings', { isClosed: true })])).toBe('closed-half');
  });
  it('is none when a half’s Account is missing (B2)', () => {
    expect(transferLock(out, into, [from])).toBe('none');
  });
});
