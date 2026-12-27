import { describe, expect, it } from 'vitest';
import {
  type BookId,
  type Category,
  type DeleteTarget,
  buildDeleteBundle,
  checkRestore,
} from '../..';
import {
  NOW,
  book,
  category,
  chequing,
  ctx,
  entryItem,
  savedReport,
  savedReportItem,
  savings,
  transferItem,
} from './fixtures';

const closed = { ...chequing, isClosed: true };
const usd2 = { ...savings, id: 'usd2' as never };

describe('checkRestore', () => {
  it('asks when the Entry is linked to a Budget in Recently Deleted (story 89)', () => {
    const budgetItem = {
      ...entryItem(),
      id: 'g9:bud',
      itemType: 'budget',
      itemId: 'bud1',
      title: 'Groceries',
    } as const;
    const linked = entryItem({ manualBudgetId: 'bud1' });
    expect(checkRestore(linked, ctx({ bin: [budgetItem] }))).toEqual({
      kind: 'budget-in-recently-deleted',
      budgetItemId: 'g9:bud',
      budgetName: 'Groceries',
    });
  });

  it('is ok when the Budget is live or gone for good, or the link is another Budget', () => {
    const linked = entryItem({ manualBudgetId: 'bud1' });
    expect(checkRestore(linked, ctx())).toEqual({ kind: 'ok' });
    const other = { ...entryItem(), id: 'g9:o', itemType: 'budget', itemId: 'other' } as const;
    expect(checkRestore(linked, ctx({ bin: [other] }))).toEqual({ kind: 'ok' });
  });

  it('is ok when everything is still there', () => {
    expect(checkRestore(entryItem(), ctx())).toEqual({ kind: 'ok' });
    expect(checkRestore(transferItem(), ctx())).toEqual({ kind: 'ok' });
  });

  it('offers the open same-currency Accounts when the Account is closed', () => {
    const check = checkRestore(entryItem(), ctx({ accounts: [closed, savings, usd2] }));
    expect(check).toEqual({
      kind: 'account-closed',
      targets: [savings, usd2],
      preselect: null,
    });
  });

  it('preselects the Default Account only when it is a target', () => {
    const def = { ...savings, isDefault: true };
    expect(checkRestore(entryItem(), ctx({ accounts: [closed, def] }))).toMatchObject({
      preselect: def.id,
    });
    const otherCurrency = { ...def, currency: 'EUR' as never };
    expect(checkRestore(entryItem(), ctx({ accounts: [closed, otherCurrency] }))).toEqual({
      kind: 'no-open-account',
    });
  });

  it('refuses when no open Account has the currency', () => {
    expect(checkRestore(entryItem(), ctx({ accounts: [closed] }))).toEqual({
      kind: 'no-open-account',
    });
  });

  it('refuses a Balance Correction on a closed Account instead of moving it', () => {
    const correction = entryItem({ kind: 'balance-correction', categoryId: null });
    expect(checkRestore(correction, ctx({ accounts: [closed, savings] }))).toEqual({
      kind: 'no-open-account',
    });
  });

  it('refuses a Transfer with either half on a closed Account', () => {
    expect(checkRestore(transferItem(), ctx({ accounts: [closed, savings] }))).toEqual({
      kind: 'transfer-half-closed',
    });
    const closedTo = { ...savings, isClosed: true };
    expect(checkRestore(transferItem(), ctx({ accounts: [chequing, closedTo] }))).toEqual({
      kind: 'transfer-half-closed',
    });
  });

  it('restores an archived Category or Book as is', () => {
    const archived = category('food', { isArchived: true });
    expect(checkRestore(entryItem(), ctx({ categories: [archived] }))).toEqual({ kind: 'ok' });
    const biz = book('biz', { isArchived: true });
    expect(checkRestore(entryItem({ bookId: biz.id }), ctx({ books: [biz] }))).toEqual({
      kind: 'ok',
    });
  });

  it('says a missing parent is in Recently Deleted when its item is in the bin', () => {
    const accountItem = { ...entryItem(), itemType: 'account' as const, itemId: 'chequing' };
    expect(checkRestore(entryItem(), ctx({ accounts: [savings], bin: [accountItem] }))).toEqual({
      kind: 'parent-in-recently-deleted',
      parent: 'account',
    });
  });

  it('finds a Subcategory deleted inside its main Category item', () => {
    const pizza = category('pizza').id;
    const foodItem = {
      ...entryItem(),
      itemType: 'category' as const,
      itemId: 'food',
      categoryIds: ['food', pizza],
    };
    const check = checkRestore(
      entryItem({ subcategoryId: pizza }),
      ctx({ categories: [category('food')], bin: [foodItem] }),
    );
    expect(check).toEqual({ kind: 'parent-in-recently-deleted', parent: 'subcategory' });
  });

  it('says a missing parent is gone when it is not in the bin', () => {
    expect(checkRestore(entryItem(), ctx({ accounts: [savings] }))).toEqual({
      kind: 'parent-gone',
      parent: 'account',
    });
    expect(checkRestore(entryItem(), ctx({ categories: [] }))).toEqual({
      kind: 'parent-gone',
      parent: 'category',
    });
    expect(checkRestore(entryItem({ subcategoryId: category('pizza').id }), ctx())).toEqual({
      kind: 'parent-gone',
      parent: 'subcategory',
    });
    expect(checkRestore(entryItem({ bookId: 'biz' as never }), ctx())).toEqual({
      kind: 'parent-gone',
      parent: 'book',
    });
  });

  it('treats the Home Book as always there', () => {
    expect(checkRestore(entryItem(), ctx({ books: [] }))).toEqual({ kind: 'ok' });
  });

  it('never refuses an account restore even when defaultBookId is missing, archived, or in the bin', () => {
    const biz = book('biz');
    const [accountItem] = buildDeleteBundle(
      [{ type: 'account', account: { ...chequing, defaultBookId: biz.id } }],
      NOW,
      'g-acc',
    ).items;
    if (accountItem === undefined) throw new Error('fixture');
    const [bookInBin] = buildDeleteBundle([{ type: 'book', book: biz }], NOW, 'g-book').items;
    if (bookInBin === undefined) throw new Error('fixture');

    expect(checkRestore(accountItem, ctx({ books: [] }))).toEqual({ kind: 'ok' });
    expect(checkRestore(accountItem, ctx({ books: [{ ...biz, isArchived: true }] }))).toEqual({
      kind: 'ok',
    });
    expect(checkRestore(accountItem, ctx({ books: [], bin: [bookInBin] }))).toEqual({
      kind: 'ok',
    });
    expect(
      checkRestore(
        buildDeleteBundle(
          [{ type: 'account', account: { ...chequing, defaultBookId: 'gone' as BookId } }],
          NOW,
          'g-acc2',
        ).items[0] ?? accountItem,
        ctx({ books: [] }),
      ),
    ).toEqual({ kind: 'ok' });
  });

  describe('Category and Book items', () => {
    const itemOf = (target: DeleteTarget) => {
      const [item] = buildDeleteBundle([target], NOW, 'g-cb').items;
      if (item === undefined) throw new Error('fixture');
      return item;
    };
    const categoryItem = (c: Category) =>
      itemOf({ type: 'category', category: c, subcategories: [], savedTitles: [], limits: [] });

    it('is ok for a Category or Book nobody else holds the name of', () => {
      expect(checkRestore(categoryItem(category('food')), ctx({ categories: [] }))).toEqual({
        kind: 'ok',
      });
      expect(checkRestore(itemOf({ type: 'book', book: book('biz') }), ctx({ books: [] }))).toEqual(
        { kind: 'ok' },
      );
    });

    it('refuses a Category whose name a live main Category holds, archived ones included', () => {
      const live = { ...category('food2'), name: ' FOOD ', isArchived: true };
      expect(checkRestore(categoryItem(category('food')), ctx({ categories: [live] }))).toEqual({
        kind: 'name-taken',
        name: 'food',
      });
    });

    it('refuses a Subcategory only for a name taken under the same parent', () => {
      const parent = category('food');
      const sub = { ...category('pizza'), parentId: parent.id };
      const sibling = { ...category('pie'), name: 'pizza', parentId: parent.id };
      const elsewhere = { ...sibling, parentId: category('rent').id };
      expect(checkRestore(categoryItem(sub), ctx({ categories: [parent, sibling] }))).toEqual({
        kind: 'name-taken',
        name: sub.name,
      });
      expect(checkRestore(categoryItem(sub), ctx({ categories: [parent, elsewhere] }))).toEqual({
        kind: 'ok',
      });
    });

    it('checks the parent before the name', () => {
      const sub = { ...category('pizza'), parentId: category('food').id };
      expect(checkRestore(categoryItem(sub), ctx({ categories: [] }))).toEqual({
        kind: 'parent-gone',
        parent: 'category',
      });
    });

    it('refuses a Book whose name a live Book holds, archived and Home included', () => {
      const biz = book('biz', { name: 'Studio' });
      const live = book('other', { name: 'studio', isArchived: true });
      expect(checkRestore(itemOf({ type: 'book', book: biz }), ctx({ books: [live] }))).toEqual({
        kind: 'name-taken',
        name: 'Studio',
      });
      const home = book('home', { name: 'Home' });
      expect(
        checkRestore(
          itemOf({ type: 'book', book: { ...biz, name: 'HOME' } }),
          ctx({ books: [home] }),
        ),
      ).toEqual({ kind: 'name-taken', name: 'HOME' });
    });

    it('checks a Saved Report: name taken (case and spaces ignored), cap at 200, free name passes', () => {
      const item = savedReportItem(savedReport('r1', 'Q4 Clinic'));
      expect(checkRestore(item, ctx())).toEqual({ kind: 'ok' });
      expect(checkRestore(item, ctx({ savedReports: [savedReport('r2', ' q4 clinic ')] }))).toEqual(
        { kind: 'name-taken', name: 'Q4 Clinic' },
      );
      const full = Array.from({ length: 200 }, (_, i) =>
        savedReport(`x${String(i)}`, `X${String(i)}`),
      );
      expect(checkRestore(item, ctx({ savedReports: full }))).toEqual({
        kind: 'saved-reports-full',
      });
      expect(checkRestore(item, ctx({ savedReports: full.slice(1) }))).toEqual({ kind: 'ok' });
    });

    it('counts only a name clash, not an odd stored colour, as name-taken', () => {
      const odd = book('biz', { name: 'Studio', colour: 0x00ffffff });
      expect(checkRestore(itemOf({ type: 'book', book: odd }), ctx({ books: [] }))).toEqual({
        kind: 'ok',
      });
    });
  });
});
