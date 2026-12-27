/** A waiting change of an Account is sent last: what each other waiting press then leaves (#700). */
import { type Account, type AccountId, type BookId, type CurrencyCode, utcMillis } from '@/domain';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useMergeAccounts } from '../hooks/use-account-merge';
import {
  useCloseAccount,
  useDeleteAccount,
  useReorderAccounts,
  useUpdateAccount,
} from '../hooks/use-account-writes';
import { useArchiveBook, useDeleteBook } from '../hooks/use-book-writes';
import { listAccounts } from '../repositories/accounts-repository';
import { createBookStatement, listBooks } from '../repositories/books-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { open } from './currency-writes-setup';

const ID = 'a1' as AccountId;
const OTHER = 'a2' as AccountId;
const SHOP = 'shop' as BookId;
const CAD = 'CAD' as CurrencyCode;
const CASH = testAccount({ id: ID, name: 'Cash', currency: CAD });
const BANK = testAccount({ id: OTHER, name: 'Bank', currency: CAD, sortOrder: 1 });
const CHANGED: Account = {
  ...CASH,
  name: 'Renamed',
  currency: 'USD' as CurrencyCode,
  defaultBookId: SHOP,
};
const SHOP_BOOK = {
  id: SHOP,
  name: 'Shop',
  kind: 'business' as const,
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
};

const stage = async () => {
  const app = await open(true);
  await app.db.transaction([
    createBookStatement(SHOP_BOOK, utcMillis(10)),
    accountStatement(CASH),
    accountStatement(BANK),
  ]);
  const { result } = renderHook(
    () => ({
      change: useUpdateAccount(),
      close: useCloseAccount(),
      remove: useDeleteAccount(),
      merge: useMergeAccounts(),
      reorder: useReorderAccounts(),
      archiveBook: useArchiveBook(),
      deleteBook: useDeleteBook(),
    }),
    { wrapper: wrapperFor(app.database) },
  );
  const shop = async () => {
    const book = (await listBooks(app.db)).find((one) => one.id === SHOP);
    if (book === undefined) throw new Error('no Book');
    return book;
  };
  /** Name, currency, default Book and state of the two Accounts, by name. */
  const outcome = async () => ({
    accounts: (await listAccounts(app.db))
      .filter((row) => row.id === ID || row.id === OTHER)
      .map((row) => [row.name, row.currency, row.defaultBookId, row.isClosed ? 'closed' : 'open'])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
    unsaved: app.unsaved(),
  });
  return { ...app, screen: () => result.current, shop, outcome };
};
type App = Awaited<ReturnType<typeof stage>>;

const BANK_ROW = ['Bank', 'CAD', null, 'open'];

/** Each press, and the Accounts it leaves beside the change, in either order. */
const PRESSES: Record<string, [(app: App) => Promise<unknown>, unknown[]]> = {
  'its close': [
    (app) =>
      app.screen().close.mutateAsync({
        account: CASH,
        primaryId: null,
        plan: { moves: [], stops: [] },
        viewedBookId: null,
      }),
    [BANK_ROW, ['Renamed', 'USD', SHOP, 'closed']],
  ],
  'its delete': [
    (app) => app.screen().remove.mutateAsync({ account: CASH, primaryId: null }),
    [BANK_ROW],
  ],
  'its merge into another': [
    (app) => app.screen().merge.mutateAsync({ source: CASH, target: BANK }),
    [BANK_ROW],
  ],
  'a merge of an unused one into it': [
    (app) => app.screen().merge.mutateAsync({ source: BANK, target: CASH }),
    [['Renamed', 'USD', SHOP, 'open']],
  ],
  'a new order': [
    (app) => app.screen().reorder.mutateAsync({ current: [CASH, BANK], orderedIds: [OTHER, ID] }),
    [BANK_ROW, ['Renamed', 'USD', SHOP, 'open']],
  ],
  'the archive of its new default Book': [
    async (app) =>
      app.screen().archiveBook.mutateAsync({ book: await app.shop(), accounts: [CASH, BANK] }),
    [BANK_ROW, ['Renamed', 'USD', null, 'open']],
  ],
  'the delete of its new default Book': [
    async (app) => app.screen().deleteBook.mutateAsync({ book: await app.shop() }),
    [BANK_ROW, ['Renamed', 'USD', null, 'open']],
  ],
};

describe.each(['after', 'before'])('a waiting change of an Account, with a press %s it', (when) => {
  it.each(Object.entries(PRESSES))('%s', async (_what, [press, left]) => {
    const app = await stage();
    const change = () => app.screen().change.mutateAsync(CHANGED);
    if (when === 'after') await app.keep(change);
    await app.keep(() => press(app));
    if (when === 'before') await app.keep(change);
    await app.storageBack();
    expect(await app.outcome()).toEqual({ accounts: left, unsaved: 0 });
  });
});
